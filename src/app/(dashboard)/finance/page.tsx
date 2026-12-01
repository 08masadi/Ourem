import { getAllRequests } from '@/actions/requests';
import { getCurrentUserProfile } from '@/actions/auth';
import RequestList from '@/components/requests/RequestList';
import BannerAvatar from '@/components/layout/BannerAvatar';
import { extractOvertimeFromDescription } from '@/lib/formatters';
import { CreditCard, CheckCircle2, Clock, Wallet } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function FinanceDashboardPage() {
  const [allRequests, profile] = await Promise.all([
    getAllRequests(),
    getCurrentUserProfile(),
  ]);

  const getRequestNominal = (curr: any) => {
    const isOvertime =
      curr.reimbursement_type === 'Lembur' ||
      curr.account === 'Lembur' ||
      curr.title?.startsWith('Form Lembur');
    if (isOvertime) {
      const ov = extractOvertimeFromDescription(curr.description);
      if (ov && typeof ov.nominal === 'number') {
        return ov.nominal;
      }
      return Number(curr.amount) <= 1 ? 0 : Number(curr.amount) || 0;
    }
    return Number(curr.amount) || 0;
  };

  // Requests that director has approved are ready for finance processing
  const approvedRequests = allRequests.filter((r) => r.status === 'Disetujui');
  const unpaidRequests = approvedRequests.filter((r) => r.payment_status === 'Unpaid');
  const paidRequests = approvedRequests.filter((r) => r.payment_status === 'Paid');

  const unpaidAmount = unpaidRequests.reduce((acc, curr) => acc + getRequestNominal(curr), 0);
  const paidAmount = paidRequests.reduce((acc, curr) => acc + getRequestNominal(curr), 0);

  const formatRupiah = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(amount);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner with BannerAvatar on Right */}
      <div className="role-banner bg-gradient-to-br from-slate-950 via-emerald-950 to-teal-950 border border-emerald-800/30 rounded-2xl p-5 sm:p-6 text-white flex flex-row justify-between items-center gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-emerald-200 flex items-center gap-1.5">
            <CreditCard strokeWidth={1.5} className="w-4 h-4 text-emerald-300" />
            <span className="text-emerald-200">Keuangan & Pembayaran</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-white preserve-white">
            Pembayaran Reimbursement dan Lembur
          </h1>
        </div>

        <BannerAvatar
          avatarUrl={profile?.avatar_url}
          fullName={profile?.full_name}
          email={profile?.email}
          role={profile?.role}
          department={profile?.department}
        />
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Siap Ditransfer (Unpaid) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Siap ditransfer</span>
            <Clock strokeWidth={1.5} className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </div>
          <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatRupiah(unpaidAmount)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {unpaidRequests.length} klaim
          </div>
        </div>

        {/* Card 2: Sudah Ditransfer (Paid) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Sudah ditransfer</span>
            <CheckCircle2 strokeWidth={1.5} className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatRupiah(paidAmount)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {paidRequests.length} klaim
          </div>
        </div>

        {/* Card 3: Total Klaim Disetujui */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Total klaim disetujui</span>
            <Wallet strokeWidth={1.5} className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <div className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
            {formatRupiah(unpaidAmount + paidAmount)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {approvedRequests.length} klaim disetujui
          </div>
        </div>

        {/* Card 4: Total Seluruh Transaksi */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Total seluruh transaksi</span>
            <CreditCard strokeWidth={1.5} className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-white font-mono">
            {allRequests.length} klaim
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Semua status</div>
        </div>
      </div>

      {/* Interactive Finance Request List */}
      <RequestList
        initialRequests={allRequests}
        currentRole="finance"
        title="Daftar Pembayaran"
        subtitle="Setujui pengajuan petty cash / voucher, dan klik 'Cairkan Dana' untuk mencatat transfer lunas"
      />
    </div>
  );
}
