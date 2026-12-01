'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { UserRole } from '@/types/database';
import { FileText, PlusCircle, Clock, CheckSquare, CreditCard, User } from 'lucide-react';

interface BottomNavProps {
  role: UserRole;
}

export default function BottomNav({ role }: BottomNavProps) {
  const pathname = usePathname();

  const employeeLinks = [
    { href: '/employee', label: 'Pengajuan', icon: FileText },
    { href: '/employee/new', label: 'Ajukan', icon: PlusCircle },
    { href: '/employee/overtime', label: 'Lembur', icon: Clock },
    { href: '/profile', label: 'Profil', icon: User },
  ];

  const directorLinks = [
    { href: '/director', label: 'Approval', icon: CheckSquare },
    { href: '/employee/new', label: 'Ajukan', icon: PlusCircle },
    { href: '/profile', label: 'Profil', icon: User },
  ];

  const financeLinks = [
    { href: '/finance', label: 'Pencairan', icon: CreditCard },
    { href: '/employee/new', label: 'Ajukan', icon: PlusCircle },
    { href: '/profile', label: 'Profil', icon: User },
  ];

  const links =
    role === 'director' ? directorLinks : role === 'finance' ? financeLinks : employeeLinks;

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 z-40 px-4 py-2">
      <div className="flex justify-around items-center max-w-md mx-auto">
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = pathname === link.href;

          return (
            <Link
              key={link.href}
              href={link.href}
              prefetch={false}
              className={`relative flex flex-col items-center justify-center gap-1 py-1.5 px-3 rounded-lg select-none transition-colors duration-150 cursor-pointer ${
                isActive
                  ? 'text-orange-600 dark:text-orange-400 bg-orange-500/10 font-medium'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon strokeWidth={1.5} className="w-4 h-4 relative z-10" />
              <span className="text-[11px] relative z-10">{link.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
