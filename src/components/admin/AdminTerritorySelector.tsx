/**
 * Role-Based Searchable Cascading Administrative Territory Selector
 * Uses BangladeshAdministrativeDatabase + DeliveryZoneService (1 Upazila = 1 Zone).
 * Never defaults unassigned regional admins to Dhaka or arbitrary locations.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Globe2,
  MapPin,
  Search,
  X
} from 'lucide-react';
import type { Language, UserRole } from '../../types';
import {
  findBDDistrictByIdOrName,
  findBDDivisionByIdOrName,
  findBDUpazilaByIdOrName,
  getDistrictsForDivision,
  getDivisionsList,
  getRequiredTerritoryScopeForRole,
  getUpazilasForDistrict,
  isExecutiveNationalRole,
  resolveHighestTerritoryRole
} from '../../lib/adminTerritory';
import { getZoneById } from '../../services/DeliveryZoneService';

export interface AdminTerritoryValue {
  divisionId: string;
  districtId: string;
  upazilaId: string;
  zoneId: string;
}

interface SearchOption {
  value: string;
  label: string;
  secondaryLabel?: string;
  searchKeywords: string;
}

interface SearchableGeoDropdownProps {
  id: string;
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  value: string;
  options: SearchOption[];
  disabled?: boolean;
  required?: boolean;
  onSelect: (val: string) => void;
}

const SearchableGeoDropdown: React.FC<SearchableGeoDropdownProps> = ({
  id,
  label,
  placeholder,
  searchPlaceholder,
  emptyText,
  value,
  options,
  disabled = false,
  required = false,
  onSelect
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.secondaryLabel && o.secondaryLabel.toLowerCase().includes(q)) ||
        o.searchKeywords.toLowerCase().includes(q)
    );
  }, [options, query]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="space-y-1 relative">
      <label
        htmlFor={id}
        className="font-bold text-neutral-700 dark:text-neutral-300 flex items-center justify-between text-xs"
      >
        <span>
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </span>
        {selectedOption?.secondaryLabel && (
          <span className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
            {selectedOption.secondaryLabel}
          </span>
        )}
      </label>

      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        onClick={() => {
          if (!disabled) setIsOpen((prev) => !prev);
        }}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold text-left transition-colors ${
          disabled
            ? 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-400 cursor-not-allowed'
            : isOpen
            ? 'bg-white dark:bg-neutral-800 border-indigo-500 ring-2 ring-indigo-500/20 text-neutral-900 dark:text-white cursor-pointer'
            : selectedOption
            ? 'bg-neutral-50 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white hover:border-indigo-400 cursor-pointer'
            : 'bg-neutral-50 dark:bg-neutral-800 border-amber-400/70 dark:border-amber-700/70 text-neutral-500 dark:text-neutral-400 hover:border-indigo-400 cursor-pointer'
        }`}
      >
        <span className="truncate">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {!disabled && selectedOption && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onSelect('');
                setIsOpen(false);
              }}
              className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-neutral-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {isOpen && !disabled && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-50 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-2xl overflow-hidden"
        >
          <div className="p-2 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg text-xs font-medium text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/70">
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-neutral-500">
                {emptyText}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelect(opt.value);
                      setIsOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 font-bold'
                        : 'text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-medium'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.secondaryLabel && (
                        <span className="text-[10px] font-mono tabular-nums text-neutral-400">
                          {opt.secondaryLabel}
                        </span>
                      )}
                      {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface AdminTerritorySelectorProps {
  primaryRole: UserRole | string;
  roles?: (UserRole | string)[];
  value: AdminTerritoryValue;
  onChange: (next: AdminTerritoryValue) => void;
  language?: Language;
  showUnassignedWarning?: boolean;
  idPrefix?: string;
  disabled?: boolean;
}

export const AdminTerritorySelector: React.FC<AdminTerritorySelectorProps> = ({
  primaryRole,
  roles,
  value,
  onChange,
  language = 'bn',
  showUnassignedWarning = false,
  idPrefix = 'admin-territory',
  disabled = false
}) => {
  const isBn = language === 'bn';
  const highestRole = resolveHighestTerritoryRole(primaryRole, roles);
  const scopeLevel = getRequiredTerritoryScopeForRole(highestRole);
  const isExecutive = scopeLevel === null && isExecutiveNationalRole(highestRole);

  const divisions = useMemo(() => getDivisionsList(), []);
  const selectedDiv = useMemo(
    () => findBDDivisionByIdOrName(value.divisionId),
    [value.divisionId]
  );

  const districts = useMemo(
    () => (selectedDiv ? getDistrictsForDivision(selectedDiv.id) : []),
    [selectedDiv]
  );
  const selectedDist = useMemo(
    () => (selectedDiv ? findBDDistrictByIdOrName(value.districtId, selectedDiv.id) : undefined),
    [selectedDiv, value.districtId]
  );

  const upazilas = useMemo(
    () => (selectedDist ? getUpazilasForDistrict(selectedDist.id) : []),
    [selectedDist]
  );
  const selectedUpz = useMemo(
    () =>
      selectedDist
        ? findBDUpazilaByIdOrName(value.upazilaId || value.zoneId, selectedDist.id)
        : undefined,
    [selectedDist, value.upazilaId, value.zoneId]
  );

  const divisionOptions: SearchOption[] = useMemo(
    () =>
      divisions.map((d) => ({
        value: d.id,
        label: isBn ? `${d.nameBn} (${d.nameEn})` : `${d.nameEn} (${d.nameBn})`,
        secondaryLabel: d.id,
        searchKeywords: `${d.id} ${d.nameEn} ${d.nameBn}`
      })),
    [divisions, isBn]
  );

  const districtOptions: SearchOption[] = useMemo(
    () =>
      districts.map((d) => ({
        value: d.id,
        label: isBn ? `${d.nameBn} (${d.nameEn})` : `${d.nameEn} (${d.nameBn})`,
        secondaryLabel: d.id,
        searchKeywords: `${d.id} ${d.nameEn} ${d.nameBn}`
      })),
    [districts, isBn]
  );

  const upazilaOptions: SearchOption[] = useMemo(
    () =>
      upazilas.map((u) => {
        const z = getZoneById(u.id);
        const zoneCode = z?.zone_id || u.id;
        return {
          value: u.id,
          label: isBn
            ? `${u.nameBn} (${u.nameEn}) — জোন ${zoneCode}`
            : `${u.nameEn} (${u.nameBn}) — Zone ${zoneCode}`,
          secondaryLabel: zoneCode,
          searchKeywords: `${u.id} ${zoneCode} ${u.nameEn} ${u.nameBn} ${z?.zone_name || ''} ${z?.zone_name_bn || ''}`
        };
      }),
    [upazilas, isBn]
  );

  if (isExecutive) {
    return (
      <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 flex items-start gap-2.5 text-xs">
        <Globe2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-bold text-indigo-950 dark:text-indigo-100">
            {isBn ? 'সারাদেশব্যাপী নির্বাহী অ্যাক্সেস (Nationwide Executive Access)' : 'Nationwide Executive Access'}
          </p>
          <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
            {isBn
              ? 'সুপার এডমিন এবং ম্যানেজিং ডিরেক্টরের জন্য কোনো নির্দিষ্ট বিভাগ বা জেলা সীমাবদ্ধতা প্রযোজ্য নয়।'
              : 'Super Admin and Managing Director accounts hold nationwide authority without territorial restriction.'}
          </p>
        </div>
      </div>
    );
  }

  if (!scopeLevel) {
    return null;
  }

  const isComplete =
    scopeLevel === 'division'
      ? Boolean(selectedDiv)
      : scopeLevel === 'district'
      ? Boolean(selectedDiv && selectedDist)
      : Boolean(selectedDiv && selectedDist && selectedUpz);

  const handleDivisionSelect = (nextDivId: string) => {
    if (nextDivId === value.divisionId) return;
    onChange({
      divisionId: nextDivId,
      districtId: '',
      upazilaId: '',
      zoneId: ''
    });
  };

  const handleDistrictSelect = (nextDistId: string) => {
    if (nextDistId === value.districtId) return;
    onChange({
      divisionId: value.divisionId,
      districtId: nextDistId,
      upazilaId: '',
      zoneId: ''
    });
  };

  const handleUpazilaSelect = (nextUpzId: string) => {
    const z = nextUpzId ? getZoneById(nextUpzId) : undefined;
    onChange({
      divisionId: value.divisionId,
      districtId: value.districtId,
      upazilaId: nextUpzId,
      zoneId: z?.zone_id || nextUpzId
    });
  };

  return (
    <div
      data-testid={`${idPrefix}-container`}
      className="p-4 rounded-2xl bg-neutral-50/90 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 dark:border-neutral-700 pb-2.5">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div>
            <h5 className="font-black text-xs text-neutral-900 dark:text-white">
              {isBn
                ? 'প্রশাসনিক দায়িত্বপ্রাপ্ত এলাকা (Administrative Territory Assignment)'
                : 'Administrative Territory Assignment'}
            </h5>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {scopeLevel === 'division' &&
                (isBn
                  ? 'বিভাগীয় এডমিনের জন্য ১টি বিভাগ নির্বাচন বাধ্যতামূলক।'
                  : 'Select exactly one Assigned Division for this Divisional Admin.')}
              {scopeLevel === 'district' &&
                (isBn
                  ? 'জেলা এডমিনের জন্য বিভাগ ও তার অধীনে ১টি জেলা নির্বাচন বাধ্যতামূলক।'
                  : 'Select Assigned Division first, then one Assigned District within it.')}
              {scopeLevel === 'upazila_zone' &&
                (isBn
                  ? 'উপজেলা/জোন এডমিনের জন্য বিভাগ → জেলা → উপজেলা/ডেলিভারি জোন নির্বাচন বাধ্যতামূলক।'
                  : 'Select the full Division → District → Upazila/Zone hierarchy.')}
            </p>
          </div>
        </div>

        <span className="text-[11px] font-mono tabular-nums font-bold text-neutral-600 dark:text-neutral-300">
          {scopeLevel === 'division'
            ? isBn ? 'স্তর: বিভাগ' : 'Scope: Division'
            : scopeLevel === 'district'
            ? isBn ? 'স্তর: জেলা' : 'Scope: District'
            : isBn ? 'স্তর: উপজেলা / জোন' : 'Scope: Upazila / Zone'}
        </span>
      </div>

      {showUnassignedWarning && !isComplete && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px] font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            {isBn
              ? 'অনির্ধারিত এলাকা (Unassigned Territory) — সংরক্ষণের আগে প্রয়োজনীয় প্রশাসনিক এলাকা নির্বাচন করুন।'
              : 'Unassigned Territory — please select the required administrative territory before saving.'}
          </span>
        </div>
      )}

      <div
        className={`grid grid-cols-1 gap-3 ${
          scopeLevel === 'division'
            ? 'sm:grid-cols-1'
            : scopeLevel === 'district'
            ? 'sm:grid-cols-2'
            : 'sm:grid-cols-3'
        }`}
      >
        <SearchableGeoDropdown
          id={`${idPrefix}-division`}
          label={isBn ? 'নিয়োগকৃত বিভাগ (Assigned Division)' : 'Assigned Division'}
          placeholder={isBn ? 'বিভাগ অনুসন্ধান ও নির্বাচন করুন...' : 'Search & select Division...'}
          searchPlaceholder={isBn ? 'বিভাগের নাম লিখুন (যেমন: Rangpur, ঢাকা)...' : 'Search division name...'}
          emptyText={isBn ? 'কোনো বিভাগ পাওয়া যায়নি' : 'No matching division found'}
          value={selectedDiv?.id || ''}
          options={divisionOptions}
          disabled={disabled}
          required
          onSelect={handleDivisionSelect}
        />

        {(scopeLevel === 'district' || scopeLevel === 'upazila_zone') && (
          <SearchableGeoDropdown
            id={`${idPrefix}-district`}
            label={isBn ? 'নিয়োগকৃত জেলা (Assigned District)' : 'Assigned District'}
            placeholder={
              selectedDiv
                ? isBn ? 'জেলা অনুসন্ধান ও নির্বাচন করুন...' : 'Search & select District...'
                : isBn ? 'প্রথমে বিভাগ নির্বাচন করুন' : 'Select Division first'
            }
            searchPlaceholder={isBn ? 'জেলার নাম লিখুন...' : 'Search district name...'}
            emptyText={isBn ? 'এই বিভাগে কোনো জেলা পাওয়া যায়নি' : 'No matching district found'}
            value={selectedDist?.id || ''}
            options={districtOptions}
            disabled={disabled || !selectedDiv}
            required
            onSelect={handleDistrictSelect}
          />
        )}

        {scopeLevel === 'upazila_zone' && (
          <SearchableGeoDropdown
            id={`${idPrefix}-upazila`}
            label={isBn ? 'নিয়োগকৃত উপজেলা / জোন (Assigned Upazila / Zone)' : 'Assigned Upazila / Zone'}
            placeholder={
              selectedDist
                ? isBn ? 'উপজেলা / জোন নির্বাচন করুন...' : 'Search & select Upazila / Zone...'
                : isBn ? 'প্রথমে জেলা নির্বাচন করুন' : 'Select District first'
            }
            searchPlaceholder={isBn ? 'উপজেলা বা জোন আইডি লিখুন...' : 'Search upazila or zone ID...'}
            emptyText={isBn ? 'এই জেলায় কোনো উপজেলা/জোন পাওয়া যায়নি' : 'No matching upazila/zone found'}
            value={selectedUpz?.id || ''}
            options={upazilaOptions}
            disabled={disabled || !selectedDist}
            required
            onSelect={handleUpazilaSelect}
          />
        )}
      </div>

      {isComplete && selectedDiv && (
        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 pt-1">
          {isBn ? 'নির্বাচিত এলাকা: ' : 'Selected Territory: '}
          <span className="font-bold">
            {selectedDiv.nameBn} ({selectedDiv.nameEn})
            {selectedDist ? ` → ${selectedDist.nameBn} (${selectedDist.nameEn})` : ''}
            {selectedUpz
              ? ` → ${selectedUpz.nameBn} (${selectedUpz.nameEn}) [${getZoneById(selectedUpz.id)?.zone_id || selectedUpz.id}]`
              : ''}
          </span>
        </p>
      )}
    </div>
  );
};
