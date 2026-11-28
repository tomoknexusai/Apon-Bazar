/**
 * Super Admin Role Dropdown UI Component
 * Project: Apon Bazar
 *
 * STRICT SECURITY & RBAC ENFORCEMENT:
 * - This component renders ONLY for authenticated Super Admins verified via RBAC.
 * - This component must exist ONLY in the Super Admin Dashboard header/top navigation.
 * - Selecting a role switches the administrative navigation view/dashboard for testing/management.
 * - It does NOT mutate database user records, alter permissions, or grant super admin privileges.
 */

import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { UserRole, FINAL_ROLE_DEFINITIONS } from '../../types';
import {
  isImmutableSuperAdmin,
  validateBackendRoleAccess,
  getDashboardPathForRole,
  normalizeUserRole
} from '../../lib/rbac';
import {
  Crown,
  Shield,
  ShieldCheck,
  User,
  Network,
  Store,
  Handshake,
  Truck,
  ChevronDown,
  Check,
  Landmark,
  UserCheck,
  Briefcase,
  Headphones
} from 'lucide-react';

interface RoleDropdownOption {
  role: UserRole;
  labelEn: string;
  labelBn: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const SuperAdminRoleDropdown: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { currentUser, activeRole, setActiveRole, isLoggedIn } = useAuth();
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on outside click or Escape key
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Strict RBAC Authentication Verification: Super Admin Only
  const isSuperAdminVerified = Boolean(
    isLoggedIn &&
      currentUser &&
      (isImmutableSuperAdmin(currentUser) ||
        normalizeUserRole(currentUser.primaryRole) === 'super_admin' ||
        currentUser.roles?.some((r) => normalizeUserRole(r) === 'super_admin'))
  );

  // If not authenticated Super Admin, strictly reject rendering
  if (!isSuperAdminVerified || !currentUser) {
    return null;
  }

  // Strictly the Approved Roles ONLY
  const roleOptions: RoleDropdownOption[] = [
    {
      role: 'super_admin',
      labelEn: FINAL_ROLE_DEFINITIONS.super_admin.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.super_admin.nameBn,
      icon: Crown
    },
    {
      role: 'managing_director',
      labelEn: FINAL_ROLE_DEFINITIONS.managing_director.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.managing_director.nameBn,
      icon: Briefcase
    },
    {
      role: 'divisional_admin',
      labelEn: FINAL_ROLE_DEFINITIONS.divisional_admin.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.divisional_admin.nameBn,
      icon: ShieldCheck
    },
    {
      role: 'district_admin',
      labelEn: FINAL_ROLE_DEFINITIONS.district_admin.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.district_admin.nameBn,
      icon: Shield
    },
    {
      role: 'upazila_admin',
      labelEn: FINAL_ROLE_DEFINITIONS.upazila_admin.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.upazila_admin.nameBn,
      icon: Handshake
    },
    {
      role: 'hr_officer',
      labelEn: FINAL_ROLE_DEFINITIONS.hr_officer.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.hr_officer.nameBn,
      icon: UserCheck
    },
    {
      role: 'account_officer',
      labelEn: FINAL_ROLE_DEFINITIONS.account_officer.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.account_officer.nameBn,
      icon: Landmark
    },
    {
      role: 'customer_care',
      labelEn: FINAL_ROLE_DEFINITIONS.customer_care.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.customer_care.nameBn,
      icon: Headphones
    },
    {
      role: 'delivery_rider',
      labelEn: FINAL_ROLE_DEFINITIONS.delivery_rider.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.delivery_rider.nameBn,
      icon: Truck
    },
    {
      role: 'seller',
      labelEn: FINAL_ROLE_DEFINITIONS.seller.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.seller.nameBn,
      icon: Store
    },
    {
      role: 'networker',
      labelEn: FINAL_ROLE_DEFINITIONS.networker.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.networker.nameBn,
      icon: Network
    },
    {
      role: 'customer',
      labelEn: FINAL_ROLE_DEFINITIONS.customer.nameEn,
      labelBn: FINAL_ROLE_DEFINITIONS.customer.nameBn,
      icon: User
    }
  ];

  const handleSelectRole = (targetRole: UserRole) => {
    setIsOpen(false);

    // Validate RBAC operation before executing navigation
    const validation = validateBackendRoleAccess(currentUser, targetRole);
    if (!validation.authorized) {
      console.warn('Unauthorized role switch attempt prevented:', validation.message);
      return;
    }

    // Pure administrative navigation view switch
    const switched = setActiveRole(targetRole);
    if (switched && typeof window !== 'undefined') {
      const targetPath = getDashboardPathForRole(targetRole);
      window.history.pushState({}, '', targetPath);
    }
  };

  const normalizedActiveRole = normalizeUserRole(activeRole);
  const currentOption = roleOptions.find((opt) => opt.role === normalizedActiveRole) || roleOptions[0];
  const CurrentIcon = currentOption.icon;

  return (
    <div className={`relative inline-block text-left ${className}`} ref={dropdownRef}>
      <button
        id="super-admin-role-dropdown-btn"
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="true"
        aria-expanded={isOpen}
        className="group flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-neutral-900 hover:bg-emerald-50 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-100 border border-[#A5D6A7] dark:border-neutral-700 hover:border-[#198754] shadow-xs font-bold text-xs transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/30 whitespace-nowrap shrink-0"
      >
        <CurrentIcon className="w-4 h-4 shrink-0 text-[#157347] dark:text-emerald-400" />
        <span className="font-extrabold tracking-tight text-neutral-900 dark:text-white truncate max-w-[180px]">
          {language === 'bn' ? currentOption.labelBn : currentOption.labelEn}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-neutral-500 group-hover:text-neutral-900 dark:group-hover:text-white transition-transform duration-200 shrink-0 ${
            isOpen ? 'rotate-180 text-[#157347] dark:text-emerald-400' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          id="super-admin-role-dropdown-menu"
          className="absolute right-0 top-full mt-2 w-80 sm:w-88 bg-white dark:bg-neutral-900 border border-[#C8E6C9] dark:border-neutral-800 rounded-2xl shadow-xl py-2 z-50 animate-in fade-in zoom-in-95 duration-100 divide-y divide-[#E8F5E9] dark:divide-neutral-800"
        >
          <div className="px-3.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-tight text-[#157347] dark:text-emerald-400">
                {language === 'bn' ? 'ড্যাশবোর্ড রোল পরিবর্তন' : 'Dashboard View Switcher'}
              </span>
              <span className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                {language === 'bn' ? 'সুপার এডমিন' : 'Super Admin Only'}
              </span>
            </div>
            <p className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5">
              {language === 'bn'
                ? 'অনুমোদিত ১২টি রোলের যেকোনো ড্যাশবোর্ড ভিউ নির্বাচন করুন'
                : 'Switch dashboard view across the 12 approved roles'}
            </p>
          </div>

          <div className="py-1 max-h-96 overflow-y-auto">
            {roleOptions.map((opt) => {
              const isSelected = normalizedActiveRole === opt.role;
              const OptIcon = opt.icon;

              return (
                <button
                  key={opt.role}
                  id={`super-admin-role-opt-${opt.role}`}
                  type="button"
                  onClick={() => handleSelectRole(opt.role)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#E8F5E9] dark:bg-emerald-950/50 text-[#157347] dark:text-emerald-300'
                      : 'hover:bg-[#F4FBF5] dark:hover:bg-neutral-800/70 text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-[#F4FBF5] dark:bg-neutral-800 flex items-center justify-center shrink-0 border border-[#C8E6C9] dark:border-neutral-700">
                      <OptIcon className="w-3.5 h-3.5 text-[#157347] dark:text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate text-neutral-900 dark:text-white">
                        {opt.labelEn}
                      </div>
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 font-medium truncate">
                        {opt.labelBn}
                      </div>
                    </div>
                  </div>

                  {isSelected && (
                    <div className="w-5 h-5 rounded-md bg-[#198754] text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
