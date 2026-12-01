import { getAllRequests } from '@/actions/requests';
import { getCurrentUserProfile } from '@/actions/auth';
import RequestList from '@/components/requests/RequestList';
import BannerAvatar from '@/components/layout/BannerAvatar';
import { extractOvertimeFromDescription } from '@/lib/formatters';
import { CheckSquare, Clock, CheckCircle2, Wallet } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function DirectorDashboardPage() {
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

  const pendingRequests = allRequests.filter((r) => r.status === 'Menunggu Approval');
  const approvedRequests = allRequests.filter((r) => r.status === 'Disetujui');
  const paidRequests = approvedRequests.filter((r) => r.payment_status === 'Paid');

  const pendingAmount = pendingRequests.reduce((acc, curr) => acc + getRequestNominal(curr), 0);
  const approvedAmount = approvedRequests.reduce((acc, curr) => acc + getRequestNominal(curr), 0);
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
      <div className="role-banner bg-gradient-to-br from-slate-950 via-cyan-950 to-teal-950 border border-cyan-800/30 rounded-2xl p-5 sm:p-6 text-white flex flex-row justify-between items-center gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-cyan-200 flex items-center gap-1.5">
            <CheckSquare strokeWidth={1.5} className="w-4 h-4 text-cyan-300" />
            <span className="text-cyan-200">Persetujuan Direksi</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-white preserve-white">
            Persetujuan Lembur & Klaim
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
        {/* Card 1: Perlu Disetujui */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Perlu disetujui</span>
            <Clock strokeWidth={1.5} className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </div>
          <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatRupiah(pendingAmount)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {pendingRequests.length} klaim
          </div>
        </div>

        {/* Card 2: Telah Disetujui */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Telah disetujui</span>
            <CheckCircle2 strokeWidth={1.5} className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatRupiah(approvedAmount)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {approvedRequests.length} klaim
          </div>
        </div>

        {/* Card 3: Sudah Ditransfer */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Sudah ditransfer</span>
            <CheckCircle2 strokeWidth={1.5} className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          </div>
          <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-teal-600 dark:text-teal-400">
            {formatRupiah(paidAmount)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {paidRequests.length} klaim
          </div>
        </div>

        {/* Card 4: Total Masuk */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Total masuk</span>
            <Wallet strokeWidth={1.5} className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
            {allRequests.length} klaim
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Semua divisi</div>
        </div>
      </div>

      {/* Interactive Approval List */}
      <RequestList
        initialRequests={allRequests}
        currentRole="director"
        title="Daftar Klaim"
        subtitle="Klik 'Setujui' untuk memproses pengajuan operasional"
      />
    </div>
  );
}
