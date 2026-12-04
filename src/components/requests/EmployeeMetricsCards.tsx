'use client';

import React, { useState, useEffect } from 'react';
import { ReimbursementRequest } from '@/types/database';
import { extractOvertimeFromDescription } from '@/lib/formatters';
import {
  Wallet,
  Clock,
  CheckCircle2,
  X,
  ChevronRight,
  FileText,
} from 'lucide-react';

interface EmployeeMetricsCardsProps {
  requests: ReimbursementRequest[];
}

type MetricCategory = 'petty_cash' | 'voucher' | 'lembur' | 'approved' | null;

interface RekapanRow {
  id: string;
  tanggal: string;
  jenis: string;
  account: string;
  nominal: number;
  statusText: string;
  statusType: 'pending' | 'unpaid' | 'paid' | 'rejected';
}

export default function EmployeeMetricsCards({ requests }: EmployeeMetricsCardsProps) {
  const [selectedCategory, setSelectedCategory] = useState<MetricCategory>(null);

  // Helper untuk mengenali kategori pengajuan
  const isOvertimeReq = (r: ReimbursementRequest) =>
    r.reimbursement_type === 'Lembur' ||
    r.account === 'Lembur' ||
    r.title?.startsWith('Form Lembur');

  const isVoucherReq = (r: ReimbursementRequest) =>
    !isOvertimeReq(r) && r.reimbursement_type === 'Voucher';

  const isPettyCashReq = (r: ReimbursementRequest) =>
    !isOvertimeReq(r) && !isVoucherReq(r);

  // Helper untuk mengambil nominal akurat
  const getRequestNominal = (r: ReimbursementRequest) => {
    if (isOvertimeReq(r)) {
      const ov = extractOvertimeFromDescription(r.description);
      if (ov && typeof ov.nominal === 'number') {
        return ov.nominal;
      }
      return Number(r.amount) <= 1 ? 0 : Number(r.amount) || 0;
    }
    return Number(r.amount) || 0;
  };

  const formatDateIndo = (dateStr?: string) => {
    if (!dateStr) return '-';
    const clean = dateStr.split('T')[0];
    const parts = clean.split('-');
    if (parts.length === 3) {
      const [year, month, day] = parts;
      if (year && month && day) {
        return `${day}/${month}/${year}`;
      }
    }
    return dateStr;
  };

  const formatRupiah = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(amount);
  };

  // Pengajuan aktif yang belum dicairkan (bukan ditolak, bukan terhapus, dan payment_status !== 'Paid')
  const unpaidRequests = requests.filter(
    (r) =>
      r.title !== '[DELETED]' &&
      r.status !== 'Ditolak' &&
      r.payment_status !== 'Paid'
  );

  const unpaidPettyCashRequests = unpaidRequests.filter(isPettyCashReq);
  const unpaidVoucherRequests = unpaidRequests.filter(isVoucherReq);
  const unpaidOvertimeRequests = unpaidRequests.filter(isOvertimeReq);

  const unpaidPettyCashNominal = unpaidPettyCashRequests.reduce(
    (acc, curr) => acc + getRequestNominal(curr),
    0
  );
  const unpaidVoucherNominal = unpaidVoucherRequests.reduce(
    (acc, curr) => acc + getRequestNominal(curr),
    0
  );
  const unpaidOvertimeNominal = unpaidOvertimeRequests.reduce(
    (acc, curr) => acc + getRequestNominal(curr),
    0
  );

  // Pengajuan telah disetujui (siap dicairkan / sudah transfer)
  const approvedRequests = requests.filter(
    (r) => r.title !== '[DELETED]' && (r.status === 'Disetujui' || r.payment_status === 'Paid')
  );
  const approvedUnpaidRequests = approvedRequests.filter((r) => r.payment_status !== 'Paid');
  const approvedCount = approvedRequests.length;

  const toggleCategory = (cat: MetricCategory) => {
    setSelectedCategory((prev) => (prev === cat ? null : cat));
  };

  // Hardening & Polish: Keyboard accessibility (Escape key) & Background scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedCategory(null);
      }
    };
    if (selectedCategory) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [selectedCategory]);

  // Generate daftar baris rekapan per tanggal pengajuan (1 baris per tiket pengajuan)
  const getRekapanRows = (): RekapanRow[] => {
    if (!selectedCategory) return [];

    let targetRequests: ReimbursementRequest[] = [];
    if (selectedCategory === 'petty_cash') targetRequests = unpaidPettyCashRequests;
    else if (selectedCategory === 'voucher') targetRequests = unpaidVoucherRequests;
    else if (selectedCategory === 'lembur') targetRequests = unpaidOvertimeRequests;
    else if (selectedCategory === 'approved') targetRequests = approvedRequests;

    const rows: RekapanRow[] = [];

    targetRequests.forEach((req) => {
      const isOvertime = isOvertimeReq(req);
      const isPaid = req.payment_status === 'Paid';
      const isApproved = req.status === 'Disetujui' || isPaid;
      const isRejected = req.status === 'Ditolak' && !isPaid;

      let statusText = 'Menunggu Approval';
      let statusType: RekapanRow['statusType'] = 'pending';
      if (isRejected) {
        statusText = 'Ditolak';
        statusType = 'rejected';
      } else if (isApproved && isPaid) {
        statusText = 'Sudah Ditransfer (PAID)';
        statusType = 'paid';
      } else if (isApproved && !isPaid) {
        statusText = 'Siap Dicairkan (UNPAID)';
        statusType = 'unpaid';
      }

      const ov = isOvertime ? extractOvertimeFromDescription(req.description) : null;
      // Per tanggal pengajuan saja (1 baris per pengajuan)
      const tglPengajuan = req.request_date || (isOvertime ? ov?.tanggal_lembur : null) || req.created_at;
      const jenis = isOvertime ? 'Lembur' : (req.reimbursement_type || 'Petty Cash');
      const acc = isOvertime
        ? (ov?.nama_pekerjaan || req.account || 'Lembur')
        : (req.account || req.category || 'Biaya');
      const nom = getRequestNominal(req);

      rows.push({
        id: req.id,
        tanggal: formatDateIndo(tglPengajuan),
        jenis,
        account: acc,
        nominal: nom,
        statusText,
        statusType,
      });
    });

    return rows;
  };

  const rekapanRows = getRekapanRows();
  const totalNominalRekapan = rekapanRows.reduce((acc, curr) => acc + curr.nominal, 0);

  return (
    <>
      {/* 4 Kartu Ringkasan Interaktif: Native button untuk respon instan Web & Android */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Kolom 1: Petty Cash */}
        <button
          type="button"
          onClick={() => toggleCategory('petty_cash')}
          aria-expanded={selectedCategory === 'petty_cash'}
          aria-label="Lihat rekapan klaim Petty Cash"
          className={`group relative text-left w-full rounded-2xl p-4 transition-all duration-200 transform active:scale-[0.98] cursor-pointer touch-manipulation flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
            selectedCategory === 'petty_cash'
              ? 'bg-white dark:bg-slate-900 border-2 border-orange-500 ring-2 ring-orange-500/40 shadow-xl shadow-orange-950/20 -translate-y-0.5'
              : 'bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800/60 shadow-sm shadow-slate-200/50 dark:shadow-none hover:border-orange-500/50 hover:-translate-y-0.5 hover:shadow-md'
          }`}
        >
          <div className="w-full">
            <div className="flex items-center justify-between text-slate-900 dark:text-slate-200 mb-2">
              <span
                className={`text-xs font-bold transition ${
                  selectedCategory === 'petty_cash' ? 'text-orange-500 font-bold' : 'text-slate-900 dark:text-slate-200'
                }`}
              >
                Petty Cash
              </span>
              <div
                className={`w-7 h-7 rounded-xl border flex items-center justify-center transition ${
                  selectedCategory === 'petty_cash'
                    ? 'bg-orange-100 border-orange-300 text-orange-700 dark:bg-orange-500/25 dark:border-orange-500/50 dark:text-orange-300'
                    : 'bg-orange-50 border-orange-200 text-orange-600 dark:bg-orange-500/15 dark:border-orange-500/30 dark:text-orange-400 group-hover:bg-orange-100 dark:group-hover:bg-orange-500/25'
                }`}
              >
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              {formatRupiah(unpaidPettyCashNominal)}
            </div>
          </div>
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/60 w-full">
            <span className="text-[11px] font-semibold text-orange-500 dark:text-orange-400/90">
              {unpaidPettyCashRequests.length} pengajuan belum cair
            </span>
            <ChevronRight
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                selectedCategory === 'petty_cash' ? 'text-orange-400 translate-x-0.5' : 'group-hover:text-orange-400'
              }`}
            />
          </div>
        </button>

        {/* Kolom 2: Voucher Reimbursement */}
        <button
          type="button"
          onClick={() => toggleCategory('voucher')}
          aria-expanded={selectedCategory === 'voucher'}
          aria-label="Lihat rekapan klaim Voucher Reimbursement"
          className={`group relative text-left w-full rounded-2xl p-4 transition-all duration-200 transform active:scale-[0.98] cursor-pointer touch-manipulation flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
            selectedCategory === 'voucher'
              ? 'bg-white dark:bg-slate-900 border-2 border-amber-500 ring-2 ring-amber-500/40 shadow-xl shadow-amber-950/20 -translate-y-0.5'
              : 'bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800/60 shadow-sm shadow-slate-200/50 dark:shadow-none hover:border-amber-500/50 hover:-translate-y-0.5 hover:shadow-md'
          }`}
        >
          <div className="w-full">
            <div className="flex items-center justify-between text-slate-900 dark:text-slate-200 mb-2">
              <span
                className={`text-xs font-bold transition ${
                  selectedCategory === 'voucher' ? 'text-amber-500 font-bold' : 'text-slate-900 dark:text-slate-200'
                }`}
              >
                Voucher Reimbursement
              </span>
              <div
                className={`w-7 h-7 rounded-xl border flex items-center justify-center font-bold text-xs font-mono transition ${
                  selectedCategory === 'voucher'
                    ? 'bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-500/25 dark:border-amber-500/50 dark:text-amber-300'
                    : 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-400 group-hover:bg-amber-100 dark:group-hover:bg-amber-500/25'
                }`}
              >
                RP
              </div>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              {formatRupiah(unpaidVoucherNominal)}
            </div>
          </div>
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/60 w-full">
            <span className="text-[11px] font-semibold text-amber-500 dark:text-amber-400/90">
              {unpaidVoucherRequests.length} pengajuan belum cair
            </span>
            <ChevronRight
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                selectedCategory === 'voucher' ? 'text-amber-400 translate-x-0.5' : 'group-hover:text-amber-400'
              }`}
            />
          </div>
        </button>

        {/* Kolom 3: Lembur */}
        <button
          type="button"
          onClick={() => toggleCategory('lembur')}
          aria-expanded={selectedCategory === 'lembur'}
          aria-label="Lihat rekapan klaim Lembur"
          className={`group relative text-left w-full rounded-2xl p-4 transition-all duration-200 transform active:scale-[0.98] cursor-pointer touch-manipulation flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
            selectedCategory === 'lembur'
              ? 'bg-white dark:bg-slate-900 border-2 border-orange-500 ring-2 ring-orange-500/40 shadow-xl shadow-orange-950/20 -translate-y-0.5'
              : 'bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800/60 shadow-sm shadow-slate-200/50 dark:shadow-none hover:border-orange-500/50 hover:-translate-y-0.5 hover:shadow-md'
          }`}
        >
          <div className="w-full">
            <div className="flex items-center justify-between text-slate-900 dark:text-slate-200 mb-2">
              <span
                className={`text-xs font-bold transition ${
                  selectedCategory === 'lembur' ? 'text-orange-500 font-bold' : 'text-slate-900 dark:text-slate-200'
                }`}
              >
                Lembur
              </span>
              <div
                className={`w-7 h-7 rounded-xl border flex items-center justify-center transition ${
                  selectedCategory === 'lembur'
                    ? 'bg-orange-100 border-orange-300 text-orange-700 dark:bg-orange-500/25 dark:border-orange-500/50 dark:text-orange-300'
                    : 'bg-orange-50 border-orange-200 text-orange-600 dark:bg-orange-500/15 dark:border-orange-500/30 dark:text-orange-400 group-hover:bg-orange-100 dark:group-hover:bg-orange-500/25'
                }`}
              >
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              {formatRupiah(unpaidOvertimeNominal)}
            </div>
          </div>
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/60 w-full">
            <span className="text-[11px] font-semibold text-orange-500 dark:text-orange-400/90">
              {unpaidOvertimeRequests.length} pengajuan belum cair
            </span>
            <ChevronRight
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                selectedCategory === 'lembur' ? 'text-orange-400 translate-x-0.5' : 'group-hover:text-orange-400'
              }`}
            />
          </div>
        </button>

        {/* Kolom 4: Telah Disetujui */}
        <button
          type="button"
          onClick={() => toggleCategory('approved')}
          aria-expanded={selectedCategory === 'approved'}
          aria-label="Lihat rekapan klaim Telah Disetujui"
          className={`group relative text-left w-full rounded-2xl p-4 transition-all duration-200 transform active:scale-[0.98] cursor-pointer touch-manipulation flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
            selectedCategory === 'approved'
              ? 'bg-white dark:bg-slate-900 border-2 border-emerald-500 ring-2 ring-emerald-500/40 shadow-xl shadow-emerald-950/20 -translate-y-0.5'
              : 'bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800/60 shadow-sm shadow-slate-200/50 dark:shadow-none hover:border-emerald-500/50 hover:-translate-y-0.5 hover:shadow-md'
          }`}
        >
          <div className="w-full">
            <div className="flex items-center justify-between text-slate-900 dark:text-slate-200 mb-2">
              <span
                className={`text-xs font-bold transition ${
                  selectedCategory === 'approved' ? 'text-emerald-500 font-bold' : 'text-slate-900 dark:text-slate-200'
                }`}
              >
                Telah Disetujui
              </span>
              <div
                className={`w-7 h-7 rounded-xl border flex items-center justify-center transition ${
                  selectedCategory === 'approved'
                    ? 'bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-500/25 dark:border-emerald-500/50 dark:text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-500/25'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-mono tracking-tight">
              {approvedCount} transaksi
            </div>
          </div>
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/60 w-full">
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400/90">
              {approvedUnpaidRequests.length} siap dicairkan finance
            </span>
            <ChevronRight
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                selectedCategory === 'approved' ? 'text-emerald-400 translate-x-0.5' : 'group-hover:text-emerald-400'
              }`}
            />
          </div>
        </button>
      </div>

      {/* TAMPILAN MENGAMBANG (FLOATING POP-UP MODAL OVERLAY) */}
      {selectedCategory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rekapan-modal-title"
          className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
          onClick={() => setSelectedCategory(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Bar Rekapan */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/60 flex items-center justify-between gap-3 bg-white dark:bg-slate-900 sticky top-0 z-10">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span id="rekapan-modal-title" className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                  <span>Daftar Rekapan Klaim:</span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border bg-clip-padding ${
                      selectedCategory === 'petty_cash'
                        ? 'text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/30'
                        : selectedCategory === 'voucher'
                        ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30'
                        : selectedCategory === 'lembur'
                        ? 'text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/30'
                        : 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30'
                    }`}
                  >
                    {selectedCategory === 'petty_cash'
                      ? 'Petty Cash'
                      : selectedCategory === 'voucher'
                      ? 'Voucher Reimbursement'
                      : selectedCategory === 'lembur'
                      ? 'Form Lembur'
                      : 'Telah Disetujui'}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">
                    ({rekapanRows.length} data)
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 active:scale-95 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                title="Tutup Rekapan (Esc)"
                aria-label="Tutup Rekapan"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Isi Tabel Rekapan: HANYA Kolom Tanggal, Jenis, Account, Nominal, dan Status */}
            <div className="p-4 sm:p-5 overflow-y-auto max-h-[65vh] custom-scrollbar bg-slate-50/50 dark:bg-slate-900/50">
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 shadow-sm">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-800 text-[11px] sm:text-xs uppercase tracking-wider">
                      <th className="py-2.5 px-3 sm:px-4 whitespace-nowrap">Tanggal</th>
                      <th className="py-2.5 px-3 sm:px-4 whitespace-nowrap">Jenis</th>
                      <th className="py-2.5 px-3 sm:px-4 whitespace-nowrap">Account</th>
                      <th className="py-2.5 px-3 sm:px-4 whitespace-nowrap text-right">Nominal</th>
                      <th className="py-2.5 px-3 sm:px-4 whitespace-nowrap text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {rekapanRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-slate-500 dark:text-slate-400">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-400 dark:text-slate-500">
                              <FileText className="w-5 h-5" />
                            </div>
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              Tidak ada pengajuan aktif dalam kategori ini.
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      rekapanRows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                          {/* 1. Tanggal */}
                          <td className="py-2.5 px-3 sm:px-4 text-slate-600 dark:text-slate-300 font-mono whitespace-nowrap">
                            {row.tanggal}
                          </td>

                          {/* 2. Jenis */}
                          <td className="py-2.5 px-3 sm:px-4 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                row.jenis === 'Lembur'
                                  ? 'text-purple-600 dark:text-purple-400'
                                  : row.jenis === 'Voucher'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-orange-600 dark:text-orange-400'
                              }`}
                            >
                              {row.jenis}
                            </span>
                          </td>

                          {/* 3. Account */}
                          <td className="py-2.5 px-3 sm:px-4 text-slate-900 dark:text-white font-medium whitespace-nowrap">
                            {row.account}
                          </td>

                          {/* 4. Nominal */}
                          <td className="py-2.5 px-3 sm:px-4 text-right font-mono font-bold text-orange-600 dark:text-orange-400 whitespace-nowrap">
                            {row.jenis === 'Lembur' && Number(row.nominal) <= 1
                              ? '-'
                              : formatRupiah(row.nominal)}
                          </td>

                          {/* 5. Status */}
                          <td className="py-2.5 px-3 sm:px-4 text-center whitespace-nowrap">
                            {row.statusType === 'pending' && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30">
                                Menunggu Approval
                              </span>
                            )}
                            {row.statusType === 'unpaid' && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                                Siap Dicairkan (UNPAID)
                              </span>
                            )}
                            {row.statusType === 'paid' && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 dark:bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30">
                                Sudah Ditransfer (PAID)
                              </span>
                            )}
                            {row.statusType === 'rejected' && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30">
                                Ditolak
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {rekapanRows.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-50 dark:bg-slate-950 font-bold border-t-2 border-slate-200 dark:border-slate-700">
                        <td
                          colSpan={3}
                          className="py-2.5 px-3 sm:px-4 text-slate-700 dark:text-slate-300 text-right uppercase tracking-wider text-xs"
                        >
                          Total Nominal:
                        </td>
                        <td className="py-2.5 px-3 sm:px-4 text-right font-mono text-sm font-black text-slate-900 dark:text-white whitespace-nowrap">
                          {formatRupiah(totalNominalRekapan)}
                        </td>
                        <td className="py-2.5 px-3 sm:px-4 text-center text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {rekapanRows.length} item
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                Total Nominal: <strong className="text-slate-900 dark:text-white font-bold">{formatRupiah(totalNominalRekapan)}</strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="min-h-[38px] px-6 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 active:scale-95 text-slate-800 dark:text-white text-xs font-bold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
