'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { UserRole } from '@/types/database';
import {
  FileText,
  PlusCircle,
  Clock,
  CheckSquare,
  CreditCard,
  User,
} from 'lucide-react';

interface SidebarProps {
  role: UserRole;
  userName?: string;
  userEmail?: string;
  avatarUrl?: string | null;
}

export default function Sidebar({ role }: SidebarProps) {
  const pathname = usePathname();

  const employeeLinks = [
    { href: '/employee', label: 'Daftar Pengajuan', icon: FileText },
    { href: '/employee/new', label: 'Buat Pengajuan', icon: PlusCircle },
    { href: '/employee/overtime', label: 'Form Lembur', icon: Clock },
    { href: '/profile', label: 'Profil & Rekening', icon: User },
  ];

  const directorLinks = [
    { href: '/director', label: 'Approval Pengajuan', icon: CheckSquare },
    { href: '/employee/new', label: 'Ajukan Reimbursement', icon: PlusCircle },
    { href: '/profile', label: 'Profil Saya', icon: User },
  ];

  const financeLinks = [
    { href: '/finance', label: 'Pencairan Dana (Paid)', icon: CreditCard },
    { href: '/employee/new', label: 'Ajukan Reimbursement', icon: PlusCircle },
    { href: '/profile', label: 'Profil Saya', icon: User },
  ];

  const links =
    role === 'director' ? directorLinks : role === 'finance' ? financeLinks : employeeLinks;

  return (
    <aside className="hidden md:flex flex-col w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 h-screen sticky top-0 p-4 shrink-0 overflow-y-auto z-40">
      <div>
        {/* Brand Logo - Official Ouffice.co.id Transparent */}
        <div className="px-2 py-4 mb-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-center">
          <img
            src="/ouffice-logo-white.png"
            alt="Ouffice.co.id"
            className="logo-dark h-16 md:h-20 w-auto max-w-full object-contain"
          />
          <img
            src="/ouffice-logo.png"
            alt="Ouffice.co.id"
            className="logo-light h-16 md:h-20 w-auto max-w-full object-contain"
          />
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1">
          {links.map((link) => {
            const Icon = link.icon;
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                prefetch={false}
                className={`flex items-center gap-2.5 h-9 px-3 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
                  isActive
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-700/60'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/40 border border-transparent'
                }`}
              >
                <Icon
                  strokeWidth={1.5}
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-orange-600 dark:text-orange-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span>{link.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
