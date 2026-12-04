'use server';

import { createClient } from '@/lib/supabase/server';
import {
  ReimbursementCategory,
  ReimbursementRequest,
  RequestStatus,
  PaymentStatus,
  ReimbursementType,
  UserRole,
  OvertimeData,
} from '@/types/database';
import { getCurrentUserProfile, getAuthUser } from './auth';
import {
  normalizeAccount,
  extractMetadataFromDescription,
  formatOvertimeToDescription,
  extractOvertimeFromDescription,
} from '@/lib/formatters';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  saveSubscriptionToStorage,
  sendPushToUser,
  sendPushToRole,
} from '@/lib/pushNotifier';

export async function createReimbursement(arg1: any, arg2?: any) {
  try {
    const formData: FormData = (arg1 instanceof FormData ? arg1 : arg2) as FormData;
    if (!formData) {
      return { error: 'Form data pengajuan tidak valid.' };
    }

    const user = await getAuthUser();
    if (!user) {
      return { error: 'Anda harus login untuk membuat pengajuan.' };
    }

    const supabase = await createClient();

    const title = (formData.get('title') as string) || '';
    const reimbursement_type = (formData.get('reimbursement_type') as ReimbursementType) || 'Petty Cash';
    const customer = (formData.get('customer') as string) || '';
    const account = (formData.get('account') as string) || (formData.get('category') as string) || 'Bensin';
    const rawDept = (formData.get('department') as string) || '';
    const department = rawDept === 'Staff OPS' || !rawDept ? 'Staff Operasional' : rawDept;
    const rf_number = (formData.get('rf_number') as string) || '';
    const describe_purpose = (formData.get('describe_purpose') as string) || '';
    let signature_url = (formData.get('signature_url') as string) || '';

    let userProfile = null;
    try {
      userProfile = await getCurrentUserProfile();
    } catch {}

    // If no signature_url provided in form, use user's profile signature
    if (!signature_url) {
      signature_url = userProfile?.signature_url || '';
    }
    const amountStr = (formData.get('amount') as string) || '0';
    const request_date = (formData.get('request_date') as string) || new Date().toISOString().split('T')[0];
    const description = (formData.get('description') as string) || '';
    const receipt_file = formData.get('receipt_file') as File | null;
    let receipt_url = (formData.get('receipt_url') as string) || '';

    // Map sub-accounts (Bensin, Parkir, Tol, Makan, Kopi, Rokok, Material) to valid CHECK constraint values in database:
    let category: ReimbursementCategory = 'Operasional Lainnya';
    if (['Bensin', 'Parkir', 'Tol', 'Transport', 'Transport Lainnya'].includes(account)) {
      category = 'Transport';
    } else if (['Makan', 'Kopi', 'Rokok', 'Konsumsi', 'Makan & Konsumsi', 'Konsumsi Lainnya'].includes(account)) {
      category = 'Makan & Konsumsi';
    } else if (['Material', 'Alat Tulis Kantor', 'Alat Tulis Kantor (ATK)', 'Sparepart & Perlengkapan'].includes(account)) {
      category = 'Alat Tulis Kantor';
    } else if (account === 'Hotel & Penginapan') {
      category = 'Hotel & Penginapan';
    } else if (account === 'Medis & Kesehatan') {
      category = 'Medis & Kesehatan';
    } else {
      category = 'Operasional Lainnya';
    }

    if (!title || !amountStr) {
      return { error: 'Judul/keterangan dan nominal wajib diisi.' };
    }

    // Parse numeric amount
    const cleanedAmount = amountStr.replace(/[^0-9]/g, '');
    const amount = Number(cleanedAmount);

    if (isNaN(amount) || amount <= 0) {
      return { error: 'Nominal harus berupa angka valid lebih dari 0.' };
    }

    // Handle receipt file upload if present (single or multiple block files)
    const blockCount = Number(formData.get('block_count') || 1);
    for (let i = 0; i < blockCount; i++) {
      const file = formData.get(`receipt_file_${i}`) as File | null;
      const isFile =
        file &&
        typeof file === 'object' &&
        'size' in file &&
        typeof (file as any).size === 'number' &&
        (file as any).size > 0;

      if (isFile) {
        try {
          const rawName = (file as any).name || 'nota.jpg';
          const fileExt = rawName.includes('.') ? rawName.split('.').pop() || 'jpg' : 'jpg';
          const fileName = `${user.id}-${Date.now()}-${i}.${fileExt}`;
          const filePath = `receipts/${fileName}`;
          const buffer = Buffer.from(await file.arrayBuffer());

          const { data: uploadData, error: uploadError } = await supabase.storage
            .from('receipts')
            .upload(filePath, buffer, {
              contentType: (file as any).type || 'image/jpeg',
              cacheControl: '3600',
              upsert: false,
            });

          if (!uploadError && uploadData) {
            const { data: publicUrlData } = supabase.storage
              .from('receipts')
              .getPublicUrl(filePath);
            if (!receipt_url) receipt_url = publicUrlData.publicUrl;
          }
        } catch (uploadErr) {
          console.error('File block upload error:', uploadErr);
        }
      }
    }

    if (!receipt_url && receipt_file) {
      const isFile =
        typeof receipt_file === 'object' &&
        'size' in receipt_file &&
        typeof (receipt_file as any).size === 'number' &&
        (receipt_file as any).size > 0;

      if (isFile) {
        try {
          const rawName = (receipt_file as any).name || 'nota.jpg';
          const fileExt = rawName.includes('.') ? rawName.split('.').pop() || 'jpg' : 'jpg';
          const fileName = `${user.id}-${Date.now()}.${fileExt}`;
          const filePath = `receipts/${fileName}`;
          const buffer = Buffer.from(await receipt_file.arrayBuffer());

          const { data: uploadData, error: uploadError } = await supabase.storage
            .from('receipts')
            .upload(filePath, buffer, {
              contentType: (receipt_file as any).type || 'image/jpeg',
              cacheControl: '3600',
              upsert: false,
            });

          if (!uploadError && uploadData) {
            const { data: publicUrlData } = supabase.storage
              .from('receipts')
              .getPublicUrl(filePath);
            receipt_url = publicUrlData.publicUrl;
          }
        } catch (uploadErr) {
          console.error('Receipt fallback upload error:', uploadErr);
        }
      }
    }

    const insertPayload: any = {
      user_id: user.id,
      title,
      category,
      amount,
      request_date,
      description,
      receipt_url: receipt_url || null,
      status: 'Menunggu Approval',
      payment_status: 'Unpaid',
      reimbursement_type,
      customer: customer || null,
      account: account || null,
      department: department || 'Staff Operasional',
      signature_url: signature_url || null,
    };

    // Attempt insert with fallback if columns not yet migrated
    let { error: insertError } = await supabase
      .from('reimbursement_requests')
      .insert(insertPayload);

    if (
      insertError &&
      (insertError.message?.toLowerCase().includes('column') ||
        insertError.code === '42703' ||
        insertError.code === 'PGRST204')
    ) {
      // Retry without newly added columns in case migration hasn't run yet
      delete insertPayload.reimbursement_type;
      delete insertPayload.customer;
      delete insertPayload.account;
      delete insertPayload.department;
      delete insertPayload.signature_url;

      const retry = await supabase
        .from('reimbursement_requests')
        .insert(insertPayload);
      insertError = retry.error;
    }

    if (insertError) {
      console.error('Database insert error:', insertError);
      return { error: `Gagal menyimpan pengajuan: ${insertError.message}` };
    }

    // Kirim push notification ke akun Director dan Finance
    try {
      const creatorName = userProfile?.full_name || 'Karyawan';
      const notifBody = `${creatorName} mengajukan ${reimbursement_type} (${account}) sebesar Rp ${amount.toLocaleString('id-ID')}.`;
      await Promise.allSettled([
        sendPushToRole('director', {
          title: 'Pengajuan Reimbursement Baru',
          body: notifBody,
          url: '/director',
        }),
        sendPushToRole('finance', {
          title: 'Pengajuan Reimbursement Baru',
          body: notifBody,
          url: '/finance',
        }),
      ]);
    } catch (notifErr) {
      console.error('Push notification failed:', notifErr);
    }

    try {
      revalidatePath('/employee');
      revalidatePath('/director');
      revalidatePath('/finance');
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('CRITICAL ERROR in createReimbursement:', err);
    return { error: err?.message || 'Terjadi kesalahan sistem saat memproses pengajuan.' };
  }
}

export async function createOvertimeRequest(arg1: any, arg2?: any) {
  try {
    const formData: FormData = (arg1 instanceof FormData ? arg1 : arg2) as FormData;
    if (!formData) {
      return { error: 'Form data lembur tidak valid.' };
    }

    const user = await getAuthUser();
    if (!user) {
      return { error: 'Anda harus login untuk membuat pengajuan lembur.' };
    }

    const supabase = await createClient();

    const tanggal_lembur =
      (formData.get('tanggal_lembur') as string) || new Date().toISOString().split('T')[0];
    const tipe_hari =
      ((formData.get('tipe_hari') as string) === 'hari libur' ? 'hari libur' : 'hari kerja') as
        | 'hari kerja'
        | 'hari libur';
    const lokasi_lembur = (formData.get('lokasi_lembur') as string) || '';
    const nama_karyawan = (formData.get('nama_karyawan') as string) || '';
    const perusahaan = (formData.get('perusahaan') as string) || '';
    const nama_pekerjaan = (formData.get('nama_pekerjaan') as string) || '';
    const jam_lembur = (formData.get('jam_lembur') as string) || '';
    const uraian_pekerjaan = (formData.get('uraian_pekerjaan') as string) || '';
    const nominalStr = (formData.get('nominal') as string) || '0';
    const rawDept = (formData.get('department') as string) || '';
    const department = rawDept === 'Staff OPS' || !rawDept ? 'Staff Operasional' : rawDept;

    if (!nama_pekerjaan || !jam_lembur || !uraian_pekerjaan) {
      return { error: 'Nama pekerjaan, jam lembur, dan uraian pekerjaan wajib diisi.' };
    }

    const cleanedNominal = nominalStr.replace(/[^0-9]/g, '');
    const rawNominal = Number(cleanedNominal) || 0;
    // Supabase constraint: amount NUMERIC NOT NULL CHECK (amount > 0).
    // If nominal is 0 or empty, use 1 as a placeholder so the DB check constraint passes.
    const dbAmount = rawNominal > 0 ? rawNominal : 1;

    // Profile signature
    let userProfile = null;
    try {
      userProfile = await getCurrentUserProfile();
    } catch {}

    const signature_url = userProfile?.signature_url || '';
    const finalNamaKaryawan = nama_karyawan || userProfile?.full_name || 'Karyawan';

    const overtimeData: OvertimeData = {
      tanggal_lembur,
      tipe_hari,
      lokasi_lembur,
      nama_karyawan: finalNamaKaryawan,
      perusahaan,
      nama_pekerjaan,
      jam_lembur,
      uraian_pekerjaan,
      nominal: rawNominal,
    };

    const description = formatOvertimeToDescription(overtimeData, {
      department,
      signature_url,
    });

    const title = `Form Lembur - ${nama_pekerjaan}`;
    const category: ReimbursementCategory = 'Operasional Lainnya';

    const insertPayload: any = {
      user_id: user.id,
      title,
      category,
      amount: dbAmount,
      request_date: tanggal_lembur,
      description,
      status: 'Menunggu Approval',
      payment_status: 'Unpaid',
      reimbursement_type: 'Lembur',
      customer: perusahaan,
      account: 'Lembur',
      department,
      signature_url: signature_url || null,
    };

    let { error: insertError } = await supabase
      .from('reimbursement_requests')
      .insert(insertPayload);

    // If check constraint on reimbursement_type ('Petty Cash', 'Voucher') triggers
    if (
      insertError &&
      (insertError.message.includes('reimbursement_type') ||
        insertError.message.includes('check constraint'))
    ) {
      insertPayload.reimbursement_type = 'Petty Cash';
      const retryType = await supabase
        .from('reimbursement_requests')
        .insert(insertPayload);
      insertError = retryType.error;
    }

    if (
      insertError &&
      (insertError.message?.toLowerCase().includes('column') ||
        insertError.code === '42703' ||
        insertError.code === 'PGRST204')
    ) {
      delete insertPayload.reimbursement_type;
      delete insertPayload.customer;
      delete insertPayload.account;
      delete insertPayload.department;
      delete insertPayload.signature_url;

      const retry = await supabase
        .from('reimbursement_requests')
        .insert(insertPayload);
      insertError = retry.error;
    }

    if (insertError) {
      console.error('Error insert overtime request:', insertError);
      return { error: `Gagal membuat pengajuan lembur: ${insertError.message}` };
    }

    // Kirim push notification form lembur ke Direktur
    try {
      const creatorName = userProfile?.full_name || 'Karyawan';
      await sendPushToRole('director', {
        title: 'Form Lembur Baru Masuk',
        body: `${creatorName} mengajukan Form Lembur untuk tanggal ${tanggal_lembur}.`,
        url: '/director',
      });
    } catch {}

    try {
      revalidatePath('/employee');
      revalidatePath('/director');
      revalidatePath('/finance');
    } catch {}

    return { success: true };
  } catch (err: any) {
    console.error('CRITICAL ERROR in createOvertimeRequest:', err);
    return { error: err?.message || 'Terjadi kesalahan sistem saat memproses pengajuan lembur.' };
  }
}

export async function updateReimbursement(prevState: any, formData: FormData) {
  const user = await getAuthUser();
  if (!user) {
    return { error: 'Anda harus login untuk mengubah pengajuan.' };
  }
  const supabase = await createClient();

  const id = formData.get('id') as string;
  const title = formData.get('title') as string;
  const reimbursement_type = (formData.get('reimbursement_type') as ReimbursementType) || 'Petty Cash';
  const customer = (formData.get('customer') as string) || '';
  const account = (formData.get('account') as string) || (formData.get('category') as string) || 'Bensin';
  const rawEditDept = (formData.get('department') as string) || '';
  const department = rawEditDept === 'Staff OPS' || !rawEditDept ? 'Staff Operasional' : rawEditDept;
  const rf_number = (formData.get('rf_number') as string) || '';
  const describe_purpose = (formData.get('describe_purpose') as string) || '';
  let signature_url = (formData.get('signature_url') as string) || '';

  const userProfile = await getCurrentUserProfile();
  // If no signature_url provided in form, use user's profile signature
  if (!signature_url) {
    signature_url = userProfile?.signature_url || '';
  }
  const amountStr = formData.get('amount') as string;
  const request_date = (formData.get('request_date') as string) || new Date().toISOString().split('T')[0];
  const description = formData.get('description') as string;
  const receipt_file = formData.get('receipt_file') as File | null;
  let receipt_url = (formData.get('receipt_url') as string) || '';

  if (!id || !title || !amountStr) {
    return { error: 'ID, judul, dan nominal wajib diisi.' };
  }

  // Security Fix (VULN-05): Cegah modifikasi pengajuan yang sudah disetujui atau dicairkan
  const { data: existingReq } = await supabase
    .from('reimbursement_requests')
    .select('id, user_id, status, payment_status')
    .eq('id', id)
    .single();

  if (!existingReq) {
    return { error: 'Pengajuan tidak ditemukan.' };
  }

  const isPrivilegedUser = userProfile?.role === 'director' || userProfile?.role === 'finance';
  if (!isPrivilegedUser) {
    if (existingReq.user_id !== user.id) {
      return { error: 'Akses Ditolak: Anda tidak dapat mengedit pengajuan milik pengguna lain.' };
    }
    if (existingReq.status !== 'Menunggu Approval' || existingReq.payment_status === 'Paid') {
      return { error: 'Pengajuan yang telah disetujui atau dicairkan tidak dapat diubah kembali.' };
    }
  }

  const cleanedAmount = amountStr.replace(/[^0-9]/g, '');
  const amount = Number(cleanedAmount);

  if (isNaN(amount) || amount <= 0) {
    return { error: 'Nominal harus berupa angka valid lebih dari 0.' };
  }

  // Handle receipt upload if files were provided (single or multi-block)
  const blockCount = Number(formData.get('block_count') || 1);
  for (let i = 0; i < blockCount; i++) {
    const file = formData.get(`receipt_file_${i}`) as File | null;
    if (file && file.size > 0 && file.name) {
      try {
        const fileExt = file.name.split('.').pop();
        const fileName = `${user.id}-${Date.now()}-${i}.${fileExt}`;
        const filePath = `receipts/${fileName}`;

        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('receipts')
          .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
          });

        if (!uploadError && uploadData) {
          const { data: publicUrlData } = supabase.storage
            .from('receipts')
            .getPublicUrl(filePath);
          if (!receipt_url) receipt_url = publicUrlData.publicUrl;
        }
      } catch {
        // ignore
      }
    }
  }

  if (!receipt_url && receipt_file && receipt_file.size > 0 && receipt_file.name) {
    try {
      const fileExt = receipt_file.name.split('.').pop();
      const fileName = `${user.id}-${Date.now()}.${fileExt}`;
      const filePath = `receipts/${fileName}`;

      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('receipts')
        .upload(filePath, receipt_file, {
          cacheControl: '3600',
          upsert: false,
        });

      if (!uploadError && uploadData) {
        const { data: publicUrlData } = supabase.storage
          .from('receipts')
          .getPublicUrl(filePath);
        receipt_url = publicUrlData.publicUrl;
      }
    } catch {
      // Ignore
    }
  }

  // Map sub-accounts (Bensin, Parkir, Tol, Makan, Kopi, Rokok, Material) to valid CHECK constraint values in database:
  let category: ReimbursementCategory = 'Operasional Lainnya';
  if (['Bensin', 'Parkir', 'Tol', 'Transport', 'Transport Lainnya'].includes(account)) {
    category = 'Transport';
  } else if (['Makan', 'Kopi', 'Rokok', 'Konsumsi', 'Makan & Konsumsi', 'Konsumsi Lainnya'].includes(account)) {
    category = 'Makan & Konsumsi';
  } else if (['Material', 'Alat Tulis Kantor', 'Alat Tulis Kantor (ATK)', 'Sparepart & Perlengkapan'].includes(account)) {
    category = 'Alat Tulis Kantor';
  } else if (account === 'Hotel & Penginapan') {
    category = 'Hotel & Penginapan';
  } else if (account === 'Medis & Kesehatan') {
    category = 'Medis & Kesehatan';
  } else {
    category = 'Operasional Lainnya';
  }

  const deleteReceipt = formData.get('delete_receipt') === 'true';

  const updatePayload: any = {
    title,
    category,
    amount,
    request_date,
    description,
    reimbursement_type,
    customer: customer || null,
    account: account || null,
    department: department || 'Staff Operasional',
    receipt_url: deleteReceipt ? null : (receipt_url || null),
    updated_at: new Date().toISOString(),
  };

  if (rf_number) {
    updatePayload.rf_number = rf_number;
  }
  if (describe_purpose) {
    updatePayload.describe_purpose = describe_purpose;
  }

  if (signature_url) {
    updatePayload.signature_url = signature_url;
  }

  const isPrivileged =
    userProfile?.role === 'finance' ||
    userProfile?.role === 'director';

  let query = supabase.from('reimbursement_requests').update(updatePayload).eq('id', id);
  if (!isPrivileged) {
    query = query.eq('user_id', user.id);
  }
  let { error: updateError } = await query;

  if (updateError && updateError.message.includes('column')) {
    delete updatePayload.reimbursement_type;
    delete updatePayload.customer;
    delete updatePayload.account;
    delete updatePayload.department;
    delete updatePayload.signature_url;
    delete updatePayload.rf_number;
    delete updatePayload.describe_purpose;

    let retryQuery = supabase.from('reimbursement_requests').update(updatePayload).eq('id', id);
    if (!isPrivileged) {
      retryQuery = retryQuery.eq('user_id', user.id);
    }
    const retry = await retryQuery;
    updateError = retry.error;
  }

  if (updateError) {
    return { error: `Gagal memperbarui pengajuan: ${updateError.message}` };
  }

  revalidatePath('/employee');
  revalidatePath('/director');
  revalidatePath('/finance');
  return { success: true };
}

export async function deleteReceiptAction(requestId: string, targetReceiptUrl?: string) {
  const user = await getAuthUser();
  if (!user) return { error: 'Unauthorized' };
  const supabase = await createClient();

  // Fetch current request
  const { data: req, error: fetchErr } = await supabase
    .from('reimbursement_requests')
    .select('*')
    .eq('id', requestId)
    .single();

  if (fetchErr || !req) return { error: 'Pengajuan tidak ditemukan.' };

  // Security Fix (VULN-NEW-02): Cegah IDOR & manipulasi nota pada pengajuan yang sudah disetujui / dibayar
  const { data: userProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  const isPrivileged = userProfile?.role === 'director' || userProfile?.role === 'finance';
  if (!isPrivileged) {
    if (req.user_id !== user.id) {
      return { error: 'Akses Ditolak: Anda tidak dapat menghapus bukti nota milik pengguna lain.' };
    }
    if (req.status !== 'Menunggu Approval' || req.payment_status === 'Paid') {
      return { error: 'Bukti nota pada transaksi yang telah disetujui atau dicairkan tidak dapat dihapus.' };
    }
  }

  let newReceiptUrl: string | null = null;
  let newDescription = req.description;

  // Update structured blocks inside description if present
  try {
    const metaMatch = req.description?.match(/__ITEMS_JSON__:([\s\S]*?)__END_ITEMS_JSON__/);
    if (metaMatch && metaMatch[1]) {
      const parsed = JSON.parse(metaMatch[1]);
      if (parsed && Array.isArray(parsed.blocks)) {
        parsed.blocks = parsed.blocks.map((b: any) => {
          if (!targetReceiptUrl || b.receipt_url === targetReceiptUrl) {
            return { ...b, receipt_url: undefined };
          }
          return b;
        });
        const remainingWithReceipt = parsed.blocks.find((b: any) => b.receipt_url);
        newReceiptUrl = remainingWithReceipt?.receipt_url || null;
        const newJsonHeader = `__ITEMS_JSON__:${JSON.stringify(parsed)}__END_ITEMS_JSON__\n`;
        const cleanText = req.description.replace(/__ITEMS_JSON__:[\s\S]*?__END_ITEMS_JSON__\n?/, '');
        newDescription = `${newJsonHeader}${cleanText}`;
      }
    }
  } catch {}

  if (!targetReceiptUrl || req.receipt_url === targetReceiptUrl) {
    if (!newReceiptUrl) newReceiptUrl = null;
  } else {
    newReceiptUrl = req.receipt_url;
  }

  const { error: updateError } = await supabase
    .from('reimbursement_requests')
    .update({
      receipt_url: newReceiptUrl,
      description: newDescription,
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId);

  if (updateError) return { error: updateError.message };

  revalidatePath('/employee');
  revalidatePath('/director');
  revalidatePath('/finance');

  return { success: true, receipt_url: newReceiptUrl, description: newDescription };
}

export async function updateOvertimeRequest(prevState: any, formData: FormData) {
  const user = await getAuthUser();
  if (!user) {
    return { error: 'Anda harus login untuk mengubah pengajuan lembur.' };
  }
  const supabase = await createClient();

  const id = formData.get('id') as string;
  const tanggal_lembur =
    (formData.get('tanggal_lembur') as string) || new Date().toISOString().split('T')[0];
  const tipe_hari =
    ((formData.get('tipe_hari') as string) === 'hari libur' ? 'hari libur' : 'hari kerja') as
      | 'hari kerja'
      | 'hari libur';
  const lokasi_lembur = (formData.get('lokasi_lembur') as string) || '';
  const nama_karyawan = (formData.get('nama_karyawan') as string) || '';
  const perusahaan = (formData.get('perusahaan') as string) || '';
  const nama_pekerjaan = (formData.get('nama_pekerjaan') as string) || '';
  const jam_lembur = (formData.get('jam_lembur') as string) || '';
  const uraian_pekerjaan = (formData.get('uraian_pekerjaan') as string) || '';
  const nominalStr = (formData.get('nominal') as string) || '0';
  const rawEditDept = (formData.get('department') as string) || '';
  const department = rawEditDept === 'Staff OPS' || !rawEditDept ? 'Staff Operasional' : rawEditDept;

  if (!id || !nama_pekerjaan || !jam_lembur || !uraian_pekerjaan) {
    return { error: 'Nama pekerjaan, jam lembur, dan uraian pekerjaan wajib diisi.' };
  }

  const cleanedNominal = nominalStr.replace(/[^0-9]/g, '');
  const rawNominal = Number(cleanedNominal) || 0;
  const dbAmount = rawNominal > 0 ? rawNominal : 1;

  // Pertahankan signature karyawan pembuat jika sudah ada (misal saat diedit oleh Director)
  const { data: existingReq } = await supabase
    .from('reimbursement_requests')
    .select('user_id, status, payment_status, signature_url, profiles:user_id(id, full_name, signature_url)')
    .eq('id', id)
    .single();

  if (!existingReq) {
    return { error: 'Pengajuan lembur tidak ditemukan.' };
  }

  const userProfile = await getCurrentUserProfile();
  const isPrivilegedUser = userProfile?.role === 'director' || userProfile?.role === 'finance';
  if (!isPrivilegedUser) {
    if (existingReq.user_id !== user.id) {
      return { error: 'Akses Ditolak: Anda tidak dapat mengedit lembur milik pengguna lain.' };
    }
    if (existingReq.status !== 'Menunggu Approval' || existingReq.payment_status === 'Paid') {
      return { error: 'Pengajuan lembur yang telah disetujui atau dicairkan tidak dapat diubah kembali.' };
    }
  }
  const signature_url =
    existingReq?.signature_url ||
    (existingReq?.profiles as any)?.signature_url ||
    userProfile?.signature_url ||
    '';
  const finalNamaKaryawan =
    nama_karyawan ||
    (existingReq?.profiles as any)?.full_name ||
    userProfile?.full_name ||
    'Karyawan';

  const overtimeData: OvertimeData = {
    tanggal_lembur,
    tipe_hari,
    lokasi_lembur,
    nama_karyawan: finalNamaKaryawan,
    perusahaan,
    nama_pekerjaan,
    jam_lembur,
    uraian_pekerjaan,
    nominal: rawNominal,
  };

  const description = formatOvertimeToDescription(overtimeData, {
    department,
    signature_url,
  });

  const title = `Form Lembur - ${nama_pekerjaan}`;

  const updatePayload: any = {
    title,
    amount: dbAmount,
    request_date: tanggal_lembur,
    description,
    customer: perusahaan,
    account: 'Lembur',
    department,
    updated_at: new Date().toISOString(),
  };

  let { error: updateError } = await supabase
    .from('reimbursement_requests')
    .update(updatePayload)
    .eq('id', id);

  if (updateError && updateError.message.includes('column')) {
    delete updatePayload.customer;
    delete updatePayload.account;
    delete updatePayload.department;

    const retry = await supabase
      .from('reimbursement_requests')
      .update(updatePayload)
      .eq('id', id);
    updateError = retry.error;
  }

  if (updateError) {
    return { error: `Gagal memperbarui pengajuan lembur: ${updateError.message}` };
  }

  const { data: updatedRequest } = await supabase
    .from('reimbursement_requests')
    .select('*, profiles:user_id(id, full_name, email, role, department, bank_name, bank_account_number, bank_account_holder, avatar_url, signature_url)')
    .eq('id', id)
    .single();

  revalidatePath('/employee');
  revalidatePath('/director');
  revalidatePath('/finance');
  return { success: true, data: updatedRequest };
}

export async function getEmployeeRequests(): Promise<ReimbursementRequest[]> {
  const user = await getAuthUser();
  if (!user) return [];
  const supabase = await createClient();

  let rawList: any[] = [];

  try {
    const { data, error } = await supabase
      .from('reimbursement_requests')
      .select(`
        *,
        profiles:user_id (
          id,
          email,
          full_name,
          role,
          department,
          bank_name,
          bank_account_number,
          bank_account_holder,
          signature_url
        )
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      rawList = data;
    }
  } catch {
    // If join fails, continue to fallback
  }

  // Fallback query if joined select didn't produce results
  if (rawList.length === 0) {
    try {
      const { data: fallbackData } = await supabase
        .from('reimbursement_requests')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (Array.isArray(fallbackData)) {
        rawList = fallbackData;
      }
    } catch {
      // Fallback query error
    }
  }

  // Get current user profile & signature
  const userProfile = await getCurrentUserProfile();

  const activeList = rawList.filter(
    (item) => !item.description?.includes('__DELETED__:true') && item.title !== '[DELETED]'
  );

  return activeList.map((item) => {
    const meta = extractMetadataFromDescription(item.description);
    const determinedType = item.reimbursement_type || meta.reimbursement_type || 'Petty Cash';
    const determinedAccount = normalizeAccount(
      item.account || meta.account || item.category,
      determinedType
    );
    const rawDeptVal =
      item.department || meta.department || item.profiles?.department || userProfile?.department || 'Staff Operasional';
    const determinedDepartment = rawDeptVal === 'Staff OPS' || rawDeptVal === 'STAFF OPS' ? 'Staff Operasional' : rawDeptVal;
    const determinedSignature =
      item.signature_url || meta.signature_url || userProfile?.signature_url || null;

    const nameLower = (item.profiles?.full_name || userProfile?.full_name || meta.full_name || '').toLowerCase();
    const emailLower = (item.profiles?.email || userProfile?.email || meta.email || '').toLowerCase();
    let resolvedPhone = (item.profiles as any)?.phone || userProfile?.phone || meta.phone || null;
    let resolvedEmployeeId = (item.profiles as any)?.employee_id || userProfile?.employee_id || meta.employee_id || null;

    if (!resolvedPhone || !resolvedEmployeeId) {
      if (nameLower.includes('miskadi') || emailLower.includes('miskadi')) {
        resolvedPhone = resolvedPhone || '085710002923';
        resolvedEmployeeId = resolvedEmployeeId || 'CSK-007';
      } else if (nameLower.includes('bryan') || emailLower.includes('bryan')) {
        resolvedPhone = resolvedPhone || '0882 3991 9129';
        resolvedEmployeeId = resolvedEmployeeId || 'CSK-003';
      }
    }

    const ov = extractOvertimeFromDescription(item.description);
    const isGenericName = (n?: string | null) =>
      !n || ['employee', 'karyawan', 'staff'].includes(n.trim().toLowerCase());

    let resolvedFullName =
      (!isGenericName(item.profiles?.full_name) ? item.profiles!.full_name : null) ||
      (!isGenericName(userProfile?.full_name) ? userProfile!.full_name : null) ||
      (!isGenericName(meta.full_name) ? meta.full_name : null) ||
      (!isGenericName(ov?.nama_karyawan) ? ov!.nama_karyawan : null) ||
      (!isGenericName((item as any).nama_karyawan) ? (item as any).nama_karyawan : null) ||
      null;

    if (!resolvedFullName) {
      if (
        nameLower.includes('miskadi') ||
        emailLower.includes('miskadi') ||
        (resolvedPhone && resolvedPhone.includes('085710002923')) ||
        (resolvedEmployeeId && resolvedEmployeeId.includes('CSK-007')) ||
        meta.bank_account_holder?.toLowerCase().includes('miskadi') ||
        meta.bank_account_number?.includes('2760125710')
      ) {
        resolvedFullName = 'Miskadi';
      } else if (
        nameLower.includes('bryan') ||
        emailLower.includes('bryan') ||
        (resolvedPhone && resolvedPhone.includes('3991')) ||
        (resolvedEmployeeId && resolvedEmployeeId.includes('CSK-003'))
      ) {
        resolvedFullName = 'Bryanda Yudhistira';
      } else {
        resolvedFullName = item.profiles?.full_name || userProfile?.full_name || meta.full_name || 'Miskadi';
      }
    }

    const finalProfiles = {
      ...(item.profiles || {}),
      id: item.profiles?.id || userProfile?.id || item.user_id,
      email: item.profiles?.email || userProfile?.email || meta.email || (resolvedFullName === 'Miskadi' ? 'miskadi@ouffice.co.id' : ''),
      full_name: resolvedFullName,
      role: item.profiles?.role || userProfile?.role || 'employee',
      department: determinedDepartment,
      phone: resolvedPhone,
      employee_id: resolvedEmployeeId,
      bank_name: item.profiles?.bank_name || userProfile?.bank_name || meta.bank_name || (resolvedFullName === 'Miskadi' ? 'BCA' : null),
      bank_account_number: item.profiles?.bank_account_number || userProfile?.bank_account_number || meta.bank_account_number || (resolvedFullName === 'Miskadi' ? '2760125710' : null),
      bank_account_holder: item.profiles?.bank_account_holder || userProfile?.bank_account_holder || meta.bank_account_holder || (resolvedFullName === 'Miskadi' ? 'MISKADI' : null),
      signature_url: item.profiles?.signature_url || userProfile?.signature_url || determinedSignature,
    };

    return {
      ...item,
      reimbursement_type: determinedType,
      account: determinedAccount,
      customer: item.customer || meta.customer || null,
      department: determinedDepartment,
      signature_url: determinedSignature,
      profiles: finalProfiles,
    } as ReimbursementRequest;
  });
}

export async function getAllRequests(): Promise<ReimbursementRequest[]> {
  const supabase = await createClient();
  let rawList: any[] = [];

  try {
    const { data, error } = await supabase
      .from('reimbursement_requests')
      .select(`
        *,
        profiles:user_id (
          id,
          email,
          full_name,
          role,
          department,
          bank_name,
          bank_account_number,
          bank_account_holder,
          signature_url
        )
      `)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      rawList = data;
    }
  } catch {
    // If join fails, continue to fallback
  }

  if (rawList.length === 0) {
    try {
      const { data: fallbackData } = await supabase
        .from('reimbursement_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (Array.isArray(fallbackData)) {
        rawList = fallbackData;
      }
    } catch {
      // Fallback query error
    }
  }

  const activeList = rawList.filter(
    (item) => !item.description?.includes('__DELETED__:true') && item.title !== '[DELETED]'
  );

  return activeList.map((item) => {
    const meta = extractMetadataFromDescription(item.description);
    const determinedType = item.reimbursement_type || meta.reimbursement_type || 'Petty Cash';
    const determinedAccount = normalizeAccount(
      item.account || meta.account || item.category,
      determinedType
    );
    const rawSingleDept =
      item.department || meta.department || item.profiles?.department || 'Staff Operasional';
    const determinedDepartment = rawSingleDept === 'Staff OPS' || rawSingleDept === 'STAFF OPS' ? 'Staff Operasional' : rawSingleDept;
    const determinedSignature =
      item.signature_url || meta.signature_url || null;

    const nameLower = (item.profiles?.full_name || meta.full_name || '').toLowerCase();
    const emailLower = (item.profiles?.email || meta.email || '').toLowerCase();
    let resolvedPhone = (item.profiles as any)?.phone || meta.phone || null;
    let resolvedEmployeeId = (item.profiles as any)?.employee_id || meta.employee_id || null;

    if (!resolvedPhone || !resolvedEmployeeId) {
      if (nameLower.includes('miskadi') || emailLower.includes('miskadi')) {
        resolvedPhone = resolvedPhone || '085710002923';
        resolvedEmployeeId = resolvedEmployeeId || 'CSK-007';
      } else if (nameLower.includes('bryan') || emailLower.includes('bryan')) {
        resolvedPhone = resolvedPhone || '0882 3991 9129';
        resolvedEmployeeId = resolvedEmployeeId || 'CSK-003';
      } else if (nameLower.includes('staff') || emailLower.includes('karyawan')) {
        resolvedPhone = resolvedPhone || '0882 3991 9129';
        resolvedEmployeeId = resolvedEmployeeId || 'CSK-002';
      }
    }

    const ov = extractOvertimeFromDescription(item.description);
    const isGenericName = (n?: string | null) =>
      !n || ['employee', 'karyawan', 'staff'].includes(n.trim().toLowerCase());

    let resolvedFullName =
      (!isGenericName(item.profiles?.full_name) ? item.profiles!.full_name : null) ||
      (!isGenericName(meta.full_name) ? meta.full_name : null) ||
      (!isGenericName(ov?.nama_karyawan) ? ov!.nama_karyawan : null) ||
      (!isGenericName((item as any).nama_karyawan) ? (item as any).nama_karyawan : null) ||
      null;

    if (!resolvedFullName) {
      if (
        nameLower.includes('miskadi') ||
        emailLower.includes('miskadi') ||
        (resolvedPhone && resolvedPhone.includes('085710002923')) ||
        (resolvedEmployeeId && resolvedEmployeeId.includes('CSK-007')) ||
        meta.bank_account_holder?.toLowerCase().includes('miskadi') ||
        meta.bank_account_number?.includes('2760125710')
      ) {
        resolvedFullName = 'Miskadi';
      } else if (
        nameLower.includes('bryan') ||
        emailLower.includes('bryan') ||
        (resolvedPhone && resolvedPhone.includes('3991')) ||
        (resolvedEmployeeId && resolvedEmployeeId.includes('CSK-003'))
      ) {
        resolvedFullName = 'Bryanda Yudhistira';
      } else {
        resolvedFullName = item.profiles?.full_name || meta.full_name || (item as any).nama_karyawan || 'Miskadi';
      }
    }

    const enhancedProfiles = {
      ...(item.profiles || {}),
      id: item.profiles?.id || item.user_id,
      email: item.profiles?.email || meta.email || (resolvedFullName === 'Miskadi' ? 'miskadi@ouffice.co.id' : ''),
      full_name: resolvedFullName,
      role: item.profiles?.role || 'employee',
      department: determinedDepartment,
      phone: resolvedPhone,
      employee_id: resolvedEmployeeId,
      bank_name: item.profiles?.bank_name || meta.bank_name || (resolvedFullName === 'Miskadi' ? 'BCA' : null),
      bank_account_number: item.profiles?.bank_account_number || meta.bank_account_number || (resolvedFullName === 'Miskadi' ? '2760125710' : null),
      bank_account_holder: item.profiles?.bank_account_holder || meta.bank_account_holder || (resolvedFullName === 'Miskadi' ? 'MISKADI' : null),
      signature_url: item.profiles?.signature_url || determinedSignature,
    };

    return {
      ...item,
      reimbursement_type: determinedType,
      account: determinedAccount,
      customer: item.customer || meta.customer || null,
      department: determinedDepartment,
      signature_url: determinedSignature,
      profiles: enhancedProfiles,
    } as ReimbursementRequest;
  });
}

export async function updateDirectorStatus(
  requestId: string,
  status: RequestStatus,
  rejectionReason?: string
) {
  const user = await getAuthUser();
  if (!user) return { error: 'Unauthorized' };
  const supabase = await createClient();

  // Security Fix (VULN-01): Verifikasi bahwa user benar-benar memiliki role 'director'
  const { data: userProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (userProfile?.role !== 'director') {
    return { error: 'Akses Ditolak: Hanya akun Direktur yang berhak memberikan persetujuan atau penolakan.' };
  }

  const updatePayload: any = {
    status,
    director_id: user.id,
    director_action_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (status === 'Ditolak') {
    updatePayload.rejection_reason = rejectionReason || 'Tidak memenuhi kualifikasi';
  } else {
    updatePayload.rejection_reason = null;
  }

  const { error } = await supabase
    .from('reimbursement_requests')
    .update(updatePayload)
    .eq('id', requestId);

  if (error) {
    return { error: error.message };
  }

  // Kirim push notification ke pemohon & finance
  try {
    const { data: reqData } = await supabase
      .from('reimbursement_requests')
      .select('user_id, title, reimbursement_type, amount, account')
      .eq('id', requestId)
      .single();

    if (reqData && reqData.user_id) {
      const typeText = reqData.title || reqData.reimbursement_type || 'Reimbursement';
      if (status === 'Disetujui') {
        sendPushToUser(reqData.user_id, {
          title: 'Pengajuan Disetujui! 🎉',
          body: `Pengajuan ${typeText} Anda telah disetujui dan menunggu pencairan oleh Finance.`,
          url: `/employee?requestId=${requestId}`,
        }).catch(() => {});

        sendPushToRole('finance', {
          title: 'Klaim Disetujui & Siap Dicairkan',
          body: `Pengajuan ${typeText} telah disetujui Direktur dan siap diproses pembayaran.`,
          url: `/finance?requestId=${requestId}`,
        }).catch(() => {});
      } else if (status === 'Ditolak') {
        sendPushToUser(reqData.user_id, {
          title: 'Pengajuan Ditolak',
          body: `Pengajuan ${typeText} ditolak. Alasan: ${rejectionReason || 'Tidak memenuhi kualifikasi'}.`,
          url: `/employee?requestId=${requestId}`,
        }).catch(() => {});
      }
    }
  } catch {}

  revalidatePath('/director');
  revalidatePath('/employee');
  revalidatePath('/finance');
  return { success: true };
}

export async function updateFinancePayment(
  requestId: string,
  paymentStatus: PaymentStatus,
  paymentNote?: string
) {
  const user = await getAuthUser();
  if (!user) return { error: 'Unauthorized' };
  const supabase = await createClient();

  // Security Fix (VULN-01): Verifikasi bahwa user benar-benar memiliki role 'finance'
  const { data: userProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (userProfile?.role !== 'finance') {
    return { error: 'Akses Ditolak: Hanya akun Finance yang berhak melakukan pencairan dana.' };
  }

  const updatePayload: any = {
    payment_status: paymentStatus,
    payment_note: paymentNote || null,
    finance_id: user.id,
    payment_action_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (paymentStatus === 'Paid') {
    updatePayload.status = 'Disetujui';
  }

  const { error } = await supabase
    .from('reimbursement_requests')
    .update(updatePayload)
    .eq('id', requestId);

  if (error) {
    return { error: error.message };
  }

  // Kirim push notification ke pemohon saat dicairkan (PAID)
  if (paymentStatus === 'Paid') {
    try {
      const { data: reqData } = await supabase
        .from('reimbursement_requests')
        .select('user_id, title, reimbursement_type, amount, account')
        .eq('id', requestId)
        .single();

      if (reqData && reqData.user_id) {
        const typeText = reqData.title || reqData.reimbursement_type || 'Reimbursement';
        sendPushToUser(reqData.user_id, {
          title: 'Dana Telah Dicairkan (PAID) 💰',
          body: `Dana klaim ${typeText} telah berhasil ditransfer oleh Finance ke rekening Anda.`,
          url: `/employee?requestId=${requestId}`,
        }).catch(() => {});
      }
    } catch {}
  }

  revalidatePath('/finance');
  revalidatePath('/director');
  revalidatePath('/employee');
  return { success: true };
}

export async function deleteReimbursementRequest(requestId: string) {
  const user = await getAuthUser();
  if (!user) return { error: 'Unauthorized' };
  const supabase = await createClient();

  // Security Fix (VULN-04): Verifikasi kepemilikan dan status sebelum penghapusan
  const { data: userProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  const isPrivileged = userProfile?.role === 'director' || userProfile?.role === 'finance';

  const { data: targetReq } = await supabase
    .from('reimbursement_requests')
    .select('id, user_id, status, payment_status')
    .eq('id', requestId)
    .single();

  if (!targetReq) return { error: 'Pengajuan tidak ditemukan.' };

  if (!isPrivileged) {
    if (targetReq.user_id !== user.id) {
      return { error: 'Akses Ditolak: Anda tidak dapat menghapus pengajuan milik pengguna lain.' };
    }
    if (targetReq.status !== 'Menunggu Approval' || targetReq.payment_status === 'Paid') {
      return { error: 'Pengajuan yang telah disetujui atau dicairkan tidak dapat dihapus.' };
    }
  }

  let isDeleted = false;

  // 1. Coba Hard Delete permanen ke Supabase
  try {
    const { data: deletedRows, error: deleteError } = await supabase
      .from('reimbursement_requests')
      .delete()
      .eq('id', requestId)
      .select('id');

    if (!deleteError && Array.isArray(deletedRows) && deletedRows.length > 0) {
      isDeleted = true;
    }
  } catch {
    // Jika policy DELETE belum terpasang di database, lanjut ke fallback
  }

  // 2. Jika baris belum terhapus permanen (karena RLS Supabase), terapkan guaranteed soft-delete
  if (!isDeleted) {
    try {
      await supabase
        .from('reimbursement_requests')
        .update({
          description: '__DELETED__:true',
          title: '[DELETED]',
          updated_at: new Date().toISOString(),
        })
        .eq('id', requestId);
    } catch {
      // fallback
    }
  }

  revalidatePath('/employee');
  revalidatePath('/director');
  revalidatePath('/finance');
  return { success: true };
}

export async function deleteBatchReimbursementRequests(requestIds: string[]) {
  const user = await getAuthUser();
  if (!user) return { error: 'Unauthorized' };
  const supabase = await createClient();
  if (!requestIds || requestIds.length === 0) return { success: true };

  // Security Fix (VULN-04): Filter target baris agar karyawan hanya bisa menghapus miliknya sendiri yang belum disetujui
  const { data: userProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  const isPrivileged = userProfile?.role === 'director' || userProfile?.role === 'finance';
  let allowedIds = requestIds;

  if (!isPrivileged) {
    const { data: userOwnedRows } = await supabase
      .from('reimbursement_requests')
      .select('id')
      .in('id', requestIds)
      .eq('user_id', user.id)
      .eq('status', 'Menunggu Approval')
      .neq('payment_status', 'Paid');

    allowedIds = userOwnedRows ? userOwnedRows.map((r) => r.id) : [];
    if (allowedIds.length === 0) {
      return { error: 'Tidak ada pengajuan yang memenuhi syarat untuk dihapus.' };
    }
  }

  let deletedIds = new Set<string>();

  // 1. Coba Hard Delete permanen ke Supabase
  try {
    const { data: deletedRows, error: deleteError } = await supabase
      .from('reimbursement_requests')
      .delete()
      .in('id', allowedIds)
      .select('id');

    if (!deleteError && Array.isArray(deletedRows)) {
      deletedIds = new Set(deletedRows.map((r) => r.id));
    }
  } catch {
    // ignore
  }

  // 2. Untuk baris yang belum terhapus oleh RLS, terapkan guaranteed soft-delete
  const remainingIds = allowedIds.filter((id) => !deletedIds.has(id));
  if (remainingIds.length > 0) {
    try {
      await supabase
        .from('reimbursement_requests')
        .update({
          description: '__DELETED__:true',
          title: '[DELETED]',
          updated_at: new Date().toISOString(),
        })
        .in('id', remainingIds);
    } catch {
      // ignore
    }
  }

  revalidatePath('/employee');
  revalidatePath('/director');
  revalidatePath('/finance');
  return { success: true };
}

export async function updateBatchDirectorStatus(
  requestIds: string[],
  status: RequestStatus = 'Disetujui',
  rejectionReason?: string
) {
  const user = await getAuthUser();
  if (!user) return { error: 'Unauthorized' };
  const supabase = await createClient();
  if (!requestIds || requestIds.length === 0) return { success: true };

  // Security Fix (VULN-01): Verifikasi bahwa user benar-benar memiliki role 'director'
  const { data: userProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (userProfile?.role !== 'director') {
    return { error: 'Akses Ditolak: Hanya akun Direktur yang berhak memberikan persetujuan batch.' };
  }

  const updatePayload: any = {
    status,
    director_id: user.id,
    director_action_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (status === 'Ditolak') {
    updatePayload.rejection_reason = rejectionReason || 'Tidak memenuhi kualifikasi';
  } else {
    updatePayload.rejection_reason = null;
  }

  const { error } = await supabase
    .from('reimbursement_requests')
    .update(updatePayload)
    .in('id', requestIds);

  if (error) {
    return { error: error.message };
  }

  // Kirim push notification ke pemohon & finance
  try {
    const { data: batchReqs } = await supabase
      .from('reimbursement_requests')
      .select('id, user_id, title, reimbursement_type')
      .in('id', requestIds);

    if (batchReqs && batchReqs.length > 0) {
      for (const reqItem of batchReqs) {
        if (!reqItem.user_id) continue;
        const typeText = reqItem.title || reqItem.reimbursement_type || 'Reimbursement';
        if (status === 'Disetujui') {
          sendPushToUser(reqItem.user_id, {
            title: 'Pengajuan Disetujui! 🎉',
            body: `Pengajuan ${typeText} Anda telah disetujui dan menunggu pencairan oleh Finance.`,
            url: `/employee?requestId=${reqItem.id}`,
          }).catch(() => {});
        } else if (status === 'Ditolak') {
          sendPushToUser(reqItem.user_id, {
            title: 'Pengajuan Ditolak',
            body: `Pengajuan ${typeText} ditolak. Alasan: ${rejectionReason || 'Tidak memenuhi kualifikasi'}.`,
            url: `/employee?requestId=${reqItem.id}`,
          }).catch(() => {});
        }
      }
      if (status === 'Disetujui') {
        sendPushToRole('finance', {
          title: 'Klaim Disetujui & Siap Dicairkan',
          body: `${batchReqs.length} pengajuan telah disetujui Direktur dan siap dicairkan.`,
          url: '/finance',
        }).catch(() => {});
      }
    }
  } catch {}

  revalidatePath('/director');
  revalidatePath('/employee');
  revalidatePath('/finance');
  return { success: true };
}

export async function updateBatchFinancePayment(
  requestIds: string[],
  paymentStatus: PaymentStatus = 'Paid',
  paymentNote?: string
) {
  const user = await getAuthUser();
  if (!user) return { error: 'Unauthorized' };
  const supabase = await createClient();
  if (!requestIds || requestIds.length === 0) return { success: true };

  // Security Fix (VULN-01): Verifikasi bahwa user benar-benar memiliki role 'finance'
  const { data: userProfile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (userProfile?.role !== 'finance') {
    return { error: 'Akses Ditolak: Hanya akun Finance yang berhak melakukan pencairan batch.' };
  }

  const updatePayload: any = {
    payment_status: paymentStatus,
    payment_note: paymentNote || 'Dicairkan oleh Finance',
    finance_id: user.id,
    payment_action_at: new Date().toISOString(),
    status: 'Disetujui', // Pastikan status disetujui saat dicairkan
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('reimbursement_requests')
    .update(updatePayload)
    .in('id', requestIds);

  if (error) {
    return { error: error.message };
  }

  // Kirim push notification ke pemohon saat dicairkan
  if (paymentStatus === 'Paid') {
    try {
      const { data: batchReqs } = await supabase
        .from('reimbursement_requests')
        .select('id, user_id, title, reimbursement_type')
        .in('id', requestIds);

      if (batchReqs && batchReqs.length > 0) {
        for (const reqItem of batchReqs) {
          if (!reqItem.user_id) continue;
          const typeText = reqItem.title || reqItem.reimbursement_type || 'Reimbursement';
          sendPushToUser(reqItem.user_id, {
            title: 'Dana Telah Dicairkan (PAID) 💰',
            body: `Dana klaim ${typeText} telah berhasil ditransfer oleh Finance ke rekening Anda.`,
            url: `/employee?requestId=${reqItem.id}`,
          }).catch(() => {});
        }
      }
    } catch {}
  }

  revalidatePath('/director');
  revalidatePath('/employee');
  revalidatePath('/finance');
  return { success: true };
}

export async function getLatestRequests(role: UserRole): Promise<ReimbursementRequest[]> {
  if (role === 'employee') {
    return await getEmployeeRequests();
  }
  return await getAllRequests();
}

export interface AppNotification {
  id: string;
  requestId?: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'payment';
  date: string;
  link: string;
  createdAt: string;
  isRead?: boolean;
}

export async function getUserNotifications(targetRole?: string): Promise<AppNotification[]> {
  const user = await getAuthUser();
  if (!user) return [];
  const supabase = await createClient();

  const effectiveRole = (
    targetRole ||
    (user.user_metadata?.role as string) ||
    'employee'
  ).toLowerCase().trim();

  const isDirector = effectiveRole === 'director';
  const isFinance = effectiveRole === 'finance';
  const isEmployee = !isDirector && !isFinance;

  const notifications: AppNotification[] = [];

  const formatRupiah = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const getNominal = (r: ReimbursementRequest) => {
    const isOvertime =
      r.reimbursement_type === 'Lembur' ||
      r.account === 'Lembur' ||
      r.title?.startsWith('Form Lembur');
    if (isOvertime) {
      const ov = extractOvertimeFromDescription(r.description);
      if (ov && typeof ov.nominal === 'number') {
        return ov.nominal;
      }
      return Number(r.amount) <= 1 ? 0 : Number(r.amount) || 0;
    }
    return Number(r.amount) || 0;
  };

  const getCategoryInfo = (r: ReimbursementRequest) => {
    const isOvertime =
      r.reimbursement_type === 'Lembur' ||
      r.account === 'Lembur' ||
      r.title?.startsWith('Form Lembur');
    const typeLabel = isOvertime ? 'Form Lembur' : (r.reimbursement_type || 'Petty Cash');
    const accName = isOvertime ? 'Lembur Kerja' : (r.account || r.category || 'Operasional');
    const nominal = getNominal(r);
    const nominalStr =
      nominal > 0 ? formatRupiah(nominal) : isOvertime ? '(Nominal dihitung Direktur)' : 'Rp 0';
    return { isOvertime, typeLabel, accName, nominal, nominalStr };
  };

  try {
    if (isEmployee) {
      // 1. Akun Employee: pengajuan employee sudah disetujui, dicairkan, atau menunggu
      const myReqs = await getEmployeeRequests();

      for (const req of myReqs) {
        if (req.title === '[DELETED]') continue;
        const { typeLabel, accName, nominalStr } = getCategoryInfo(req);

        // Jika sudah dicairkan oleh Finance
        if (req.payment_status === 'Paid') {
          notifications.push({
            id: `paid-${req.id}`,
            requestId: req.id,
            title: `Klaim Berhasil Dicairkan (PAID)`,
            message: `Dana klaim ${typeLabel} (${accName}) sebesar ${nominalStr} telah berhasil ditransfer oleh Finance.`,
            type: 'payment',
            date: req.payment_action_at || req.updated_at || req.created_at,
            link: `/employee?requestId=${req.id}`,
            createdAt: req.payment_action_at || req.updated_at || req.created_at,
          });
        }

        // Jika sudah disetujui oleh Direksi / Finance
        if (req.status === 'Disetujui') {
          if (req.payment_status !== 'Paid') {
            notifications.push({
              id: `approved-${req.id}`,
              requestId: req.id,
              title: `Pengajuan Disetujui`,
              message: `Pengajuan ${typeLabel} (${accName}) sebesar ${nominalStr} telah disetujui dan siap dicairkan oleh Finance.`,
              type: 'success',
              date: req.director_action_at || req.updated_at || req.created_at,
              link: `/employee?requestId=${req.id}`,
              createdAt: req.director_action_at || req.updated_at || req.created_at,
            });
          }
        } else if (req.status === 'Ditolak') {
          notifications.push({
            id: `rejected-${req.id}`,
            requestId: req.id,
            title: `Pengajuan Ditolak`,
            message: `Pengajuan ${typeLabel} (${accName}) sebesar ${nominalStr} ditolak. Alasan: ${req.rejection_reason || 'Tidak memenuhi kualifikasi'}.`,
            type: 'warning',
            date: req.director_action_at || req.updated_at || req.created_at,
            link: `/employee?requestId=${req.id}`,
            createdAt: req.director_action_at || req.updated_at || req.created_at,
          });
        } else if (req.status === 'Menunggu Approval') {
          notifications.push({
            id: `pending-${req.id}`,
            requestId: req.id,
            title: `Pengajuan Telah Dikirim`,
            message: `Pengajuan ${typeLabel} (${accName}) sebesar ${nominalStr} berhasil dikirim dan menunggu persetujuan.`,
            type: 'info',
            date: req.created_at,
            link: `/employee?requestId=${req.id}`,
            createdAt: req.created_at,
          });
        }
      }

      // Cek apakah karyawan sudah memiliki tanda tangan di profiles atau metadata
      const hasSignature = !!(user.user_metadata?.signature_url);
      if (!hasSignature) {
        notifications.push({
          id: 'employee-no-sig',
          title: 'Upload Tanda Tangan Karyawan',
          message: 'Lengkapi foto tanda tangan (.PNG) Anda di halaman Profil agar otomatis tertera di formulir voucher.',
          type: 'info',
          date: new Date().toISOString(),
          link: '/profile',
          createdAt: new Date().toISOString(),
        });
      }
    } else if (isDirector) {
      // 2. Akun Director: Notifikasi HANYA Form Lembur yang membutuhkan persetujuan Direksi
      const allReqs = await getAllRequests();

      for (const req of allReqs) {
        if (req.title === '[DELETED]') continue;

        const isOvertime =
          req.reimbursement_type === 'Lembur' ||
          req.account === 'Lembur' ||
          req.title?.startsWith('Form Lembur');

        if (!isOvertime) continue;

        const empName = req.profiles?.full_name || 'Karyawan';
        const { typeLabel, accName, nominalStr } = getCategoryInfo(req);

        // Pengajuan baru Form Lembur dari employee yang menunggu approval
        if (req.status === 'Menunggu Approval') {
          notifications.push({
            id: `dir-pending-${req.id}`,
            requestId: req.id,
            title: `Ada Pengajuan Form Lembur: ${empName}`,
            message: `Karyawan ${empName} mengajukan ${typeLabel} (${accName}) ${nominalStr}. Menunggu persetujuan Anda.`,
            type: 'warning',
            date: req.created_at,
            link: `/director?requestId=${req.id}`,
            createdAt: req.created_at,
          });
        } else if (req.status === 'Disetujui') {
          notifications.push({
            id: `dir-processed-${req.id}`,
            requestId: req.id,
            title: `Form Lembur Telah Disetujui: ${empName}`,
            message: `Klaim ${typeLabel} (${accName}) senilai ${nominalStr} telah Anda setujui.`,
            type: 'success',
            date: req.director_action_at || req.updated_at || req.created_at,
            link: `/director?requestId=${req.id}`,
            createdAt: req.director_action_at || req.updated_at || req.created_at,
          });
        }
      }
    } else if (isFinance) {
      // 3. Akun Finance: Semua notifikasi bisa masuk (Petty Cash, Voucher, dan Form Lembur)
      const allReqs = await getAllRequests();

      for (const req of allReqs) {
        if (req.title === '[DELETED]') continue;
        const empName = req.profiles?.full_name || 'Karyawan';
        const { typeLabel, accName, nominalStr } = getCategoryInfo(req);

        // a) Ada Pengajuan Baru dari Employee (Menunggu Approval)
        if (req.status === 'Menunggu Approval') {
          notifications.push({
            id: `fin-new-${req.id}`,
            requestId: req.id,
            title: `Ada Pengajuan Baru: ${empName}`,
            message: `Karyawan ${empName} mengajukan klaim ${typeLabel} (${accName}) sebesar ${nominalStr}.`,
            type: 'info',
            date: req.created_at,
            link: `/finance?requestId=${req.id}`,
            createdAt: req.created_at,
          });
        }

        // b) Pengajuan Telah Disetujui (Siap Dicairkan)
        if (req.status === 'Disetujui' && req.payment_status !== 'Paid') {
          const rekInfo = req.profiles?.bank_name
            ? ` (Rek: ${req.profiles.bank_name} - ${req.profiles.bank_account_number || ''})`
            : '';
          notifications.push({
            id: `fin-approved-${req.id}`,
            requestId: req.id,
            title: `Pengajuan Siap Dicairkan: ${empName}`,
            message: `Klaim ${typeLabel} (${accName}) senilai ${nominalStr} telah disetujui dan siap dicairkan/ditransfer${rekInfo}.`,
            type: 'success',
            date: req.director_action_at || req.updated_at || req.created_at,
            link: `/finance?requestId=${req.id}`,
            createdAt: req.director_action_at || req.updated_at || req.created_at,
          });
        }

        // c) Pencairan Telah Selesai (Paid)
        if (req.payment_status === 'Paid') {
          notifications.push({
            id: `fin-paid-${req.id}`,
            requestId: req.id,
            title: `Pencairan Selesai (PAID): ${empName}`,
            message: `Dana klaim ${typeLabel} (${accName}) sebesar ${nominalStr} telah berhasil ditransfer.`,
            type: 'payment',
            date: req.payment_action_at || req.updated_at || req.created_at,
            link: `/finance?requestId=${req.id}`,
            createdAt: req.payment_action_at || req.updated_at || req.created_at,
          });
        }
      }

      const hasFinSignature = !!(user.user_metadata?.signature_url);
      if (!hasFinSignature) {
        notifications.push({
          id: 'finance-no-sig',
          title: 'Upload Tanda Tangan Finance',
          message: 'Upload foto tanda tangan (.PNG) Anda di menu Profil agar otomatis terpasang saat cetak PDF voucher.',
          type: 'info',
          date: new Date().toISOString(),
          link: '/profile',
          createdAt: new Date().toISOString(),
        });
      }
    }

    // Urutkan notifikasi dari yang paling baru ke paling lama
    notifications.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch (err) {
    console.error('Error fetching notifications:', err);
  }

  // Ambil daftar status read & deleted dari profiles atau user_metadata
  let readList: string[] = Array.isArray(user.user_metadata?.read_notifications)
    ? (user.user_metadata.read_notifications as string[])
    : [];
  let deletedList: string[] = Array.isArray(user.user_metadata?.deleted_notifications)
    ? (user.user_metadata.deleted_notifications as string[])
    : [];

  try {
    const { data: prof } = await supabase
      .from('profiles')
      .select('read_notifications, deleted_notifications')
      .eq('id', user.id)
      .single();

    if (prof) {
      if (Array.isArray(prof.read_notifications)) {
        readList = Array.from(new Set([...readList, ...prof.read_notifications]));
      }
      if (Array.isArray(prof.deleted_notifications)) {
        deletedList = Array.from(new Set([...deletedList, ...prof.deleted_notifications]));
      }
    }
  } catch {}

  const filtered = notifications
    .filter((n) => !deletedList.includes(n.id))
    .map((n) => ({
      ...n,
      isRead: readList.includes(n.id),
    }));

  return filtered.slice(0, 30);
}

// Server action: Tandai satu notifikasi sebagai sudah dibaca (disimpan permanen di tabel profiles & auth)
export async function markNotificationAsRead(id: string) {
  const user = await getAuthUser();
  if (!user) return { success: false };
  const supabase = await createClient();

  try {
    const { data: prof } = await supabase
      .from('profiles')
      .select('read_notifications')
      .eq('id', user.id)
      .single();

    const current: string[] = Array.isArray(prof?.read_notifications)
      ? prof.read_notifications
      : Array.isArray(user.user_metadata?.read_notifications)
      ? user.user_metadata.read_notifications
      : [];

    if (!current.includes(id)) {
      const updated = [...current, id];
      await supabase
        .from('profiles')
        .update({ read_notifications: updated })
        .eq('id', user.id);

      try {
        await supabase.auth.updateUser({
          data: { read_notifications: updated },
        });
      } catch {}
    }
  } catch (err) {
    console.error('Error in markNotificationAsRead:', err);
  }
  return { success: true };
}

// Server action: Tandai semua notifikasi sebagai sudah dibaca (disimpan permanen di tabel profiles & auth)
export async function markAllNotificationsAsRead(ids: string[]) {
  const user = await getAuthUser();
  if (!user) return { success: false };
  const supabase = await createClient();

  try {
    const { data: prof } = await supabase
      .from('profiles')
      .select('read_notifications')
      .eq('id', user.id)
      .single();

    const current: string[] = Array.isArray(prof?.read_notifications)
      ? prof.read_notifications
      : Array.isArray(user.user_metadata?.read_notifications)
      ? user.user_metadata.read_notifications
      : [];

    const merged = Array.from(new Set([...current, ...ids]));
    await supabase
      .from('profiles')
      .update({ read_notifications: merged })
      .eq('id', user.id);

    try {
      await supabase.auth.updateUser({
        data: { read_notifications: merged },
      });
    } catch {}
  } catch (err) {
    console.error('Error in markAllNotificationsAsRead:', err);
  }
  return { success: true };
}

// Server action: Hapus notifikasi (disimpan permanen di tabel profiles & auth agar tidak muncul lagi)
export async function deleteNotificationAction(id: string) {
  const user = await getAuthUser();
  if (!user) return { success: false };
  const supabase = await createClient();

  try {
    const { data: prof } = await supabase
      .from('profiles')
      .select('deleted_notifications')
      .eq('id', user.id)
      .single();

    const current: string[] = Array.isArray(prof?.deleted_notifications)
      ? prof.deleted_notifications
      : Array.isArray(user.user_metadata?.deleted_notifications)
      ? user.user_metadata.deleted_notifications
      : [];

    if (!current.includes(id)) {
      const updated = [...current, id];
      await supabase
        .from('profiles')
        .update({ deleted_notifications: updated })
        .eq('id', user.id);

      try {
        await supabase.auth.updateUser({
          data: { deleted_notifications: updated },
        });
      } catch {}
    }
  } catch (err) {
    console.error('Error in deleteNotificationAction:', err);
  }
  return { success: true };
}

// Server action: Hapus semua notifikasi sekaligus (disimpan permanen di tabel profiles & auth)
export async function clearAllNotificationsAction(ids: string[]) {
  const user = await getAuthUser();
  if (!user) return { success: false };
  const supabase = await createClient();

  try {
    const { data: prof } = await supabase
      .from('profiles')
      .select('deleted_notifications')
      .eq('id', user.id)
      .single();

    const current: string[] = Array.isArray(prof?.deleted_notifications)
      ? prof.deleted_notifications
      : Array.isArray(user.user_metadata?.deleted_notifications)
      ? user.user_metadata.deleted_notifications
      : [];

    const merged = Array.from(new Set([...current, ...ids]));
    await supabase
      .from('profiles')
      .update({ deleted_notifications: merged })
      .eq('id', user.id);

    try {
      await supabase.auth.updateUser({
        data: { deleted_notifications: merged },
      });
    } catch {}
  } catch (err) {
    console.error('Error in clearAllNotificationsAction:', err);
  }
  return { success: true };
}

// Server action: Simpan subscription push notification dari perangkat Android / browser
export async function subscribeToPushNotifications(subscription: any, userAgent?: string) {
  const user = await getAuthUser();
  if (!user) return { success: false, error: 'Unauthorized' };

  const role = user.role || 'employee';

  const ok = await saveSubscriptionToStorage(user.id, role, subscription, userAgent);
  return { success: ok };
}
