import React, { useState } from 'react';
import {
  Bike,
  Footprints,
  Clock,
  MapPin,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Truck,
  CheckCircle2
} from 'lucide-react';
import riderHeroImg from '../../assets/images/apon_bazar_delivery_hero_1795834861444.jpg';

interface DeliveryRiderAdBannerProps {
  onRegisterRider?: () => void;
}

const RIDER_HIGHLIGHTS = [
  { label: 'Motorcycle Delivery', icon: Bike },
  { label: 'Bicycle Delivery', icon: Bike },
  { label: 'Walking Delivery', icon: Footprints },
  { label: 'Flexible Working Opportunities', icon: Clock },
  { label: 'Local Delivery Zones', icon: MapPin }
] as const;

export const DeliveryRiderAdBanner: React.FC<DeliveryRiderAdBannerProps> = ({
  onRegisterRider
}) => {
  const [showLearnMore, setShowLearnMore] = useState(false);
  const [imgError, setImgError] = useState(false);

  const handleOpenRiderRegistration = () => {
    if (onRegisterRider) {
      onRegisterRider();
      return;
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('open-role-application', {
          detail: { role: 'delivery_rider' }
        })
      );
    }
  };

  return (
    <section
      id="aponbazar-delivery-rider-ad"
      aria-labelledby="delivery-rider-ad-heading"
      className="relative overflow-hidden rounded-2xl border border-[#007a00]/80 dark:border-emerald-700/70 bg-gradient-to-br from-[#007a00] via-[#006600] to-[#004d00] text-white shadow-md"
    >
      {/* Top Orange Brand Accent Stripe */}
      <div className="h-1.5 w-full bg-gradient-to-r from-orange-500 via-orange-400 to-amber-400" />

      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Content Column */}
        <div className="lg:col-span-7 p-5 sm:p-7 lg:p-8 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            {/* Exact Corporate Delivery Branding Header */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold tracking-wider uppercase">
              <span className="text-white">APON BAZAR</span>
              <span aria-hidden="true" className="text-orange-400">·</span>
              <span className="text-orange-300">APON BAZAR DELIVERY</span>
              <span aria-hidden="true" className="text-emerald-300/70">·</span>
              <span className="normal-case tracking-normal font-medium text-emerald-100">
                Shop Smart • Live Better
              </span>
            </div>

            <h2
              id="delivery-rider-ad-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight [text-wrap:balance]"
            >
              Become an Apon Bazar Delivery Partner
            </h2>

            <p className="text-sm sm:text-base text-emerald-50 leading-relaxed max-w-2xl">
              Join Apon Bazar as a Delivery Partner. Work flexibly and deliver products to customers in your local area.
            </p>
          </div>

          {/* Highlights List */}
          <ul
            aria-label="Delivery partner highlights"
            className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-1"
          >
            {RIDER_HIGHLIGHTS.map(({ label, icon: Icon }) => (
              <li
                key={label}
                className="flex items-center gap-2.5 text-sm font-semibold text-white"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/15 text-orange-300 border border-white/20">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>{label}</span>
              </li>
            ))}
          </ul>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
            <button
              id="delivery-rider-ad-register-btn"
              type="button"
              onClick={handleOpenRiderRegistration}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.99] text-white font-bold text-sm shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#006600]"
            >
              <span>Register as a Rider</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>

            <button
              id="delivery-rider-ad-learn-more-btn"
              type="button"
              aria-expanded={showLearnMore}
              aria-controls="delivery-rider-ad-details"
              onClick={() => setShowLearnMore((prev) => !prev)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-white hover:bg-emerald-50 text-[#006600] font-bold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#006600]"
            >
              <span>Learn More</span>
              {showLearnMore ? (
                <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Expandable Learn More Details */}
          {showLearnMore && (
            <div
              id="delivery-rider-ad-details"
              className="mt-1 rounded-xl border border-white/20 bg-black/20 p-4 space-y-3 text-sm text-white"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <p className="font-bold text-white flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
                    <span>Choose Your Transport</span>
                  </p>
                  <p className="text-xs text-emerald-100 leading-relaxed">
                    Deliver using a motorcycle, bicycle, or on foot depending on your preference and route distance.
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-white flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
                    <span>Flexible Schedule</span>
                  </p>
                  <p className="text-xs text-emerald-100 leading-relaxed">
                    Select part-time or full-time shifts that fit your availability across morning, afternoon, or evening hours.
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-white flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
                    <span>Local Area Assignment</span>
                  </p>
                  <p className="text-xs text-emerald-100 leading-relaxed">
                    Operate inside your own Upazila and local delivery zones with direct hub coordination.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
                <p className="text-xs font-medium text-emerald-100">
                  Official APON BAZAR DELIVERY onboarding · Shop Smart • Live Better
                </p>
                <button
                  type="button"
                  onClick={handleOpenRiderRegistration}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-300 hover:text-orange-200 cursor-pointer"
                >
                  <span>Open Rider Registration Form</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Visual Promotional Image Column */}
        <div className="lg:col-span-5 relative min-h-[250px] sm:min-h-[320px] lg:min-h-full bg-[#005500] overflow-hidden flex items-center justify-center">
          {!imgError ? (
            <img
              src={riderHeroImg}
              alt="APON BAZAR DELIVERY rider wearing green and white Apon Bazar jacket, helmet, gloves, and large green Apon Bazar delivery backpack beside motorcycle and bicycle"
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-center lg:absolute lg:inset-0"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-center p-8 text-white gap-3">
              <div className="h-16 w-16 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
                <Truck className="h-8 w-8 text-orange-400" aria-hidden="true" />
              </div>
              <p className="text-base font-bold tracking-wide">APON BAZAR DELIVERY</p>
              <p className="text-xs text-emerald-100 max-w-xs">
                Shop Smart • Live Better — Motorcycle, Bicycle &amp; Walking delivery opportunities in your local zone.
              </p>
            </div>
          )}

          {/* Bottom Corporate Brand Footer Overlay on Image */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-4 py-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold tracking-wide text-white">
                APON BAZAR <span className="text-orange-400">DELIVERY</span>
              </p>
              <p className="text-[11px] font-medium text-emerald-100">
                Shop Smart • Live Better
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
