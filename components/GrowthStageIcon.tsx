import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { TimelineSegmentState } from '../utils/vegetationTimeline';

export type GrowthStageVisualKind =
  | 'sprout'
  | 'seedling'
  | 'vegetative'
  | 'hardening'
  | 'flowering'
  | 'head'
  | 'root_bulb'
  | 'fruiting'
  | 'ripening';

/**
 * Maps every crop growth stage ID (from constants/crops.ts & NURSERY_STAGES)
 * to a botanically accurate animated icon archetype.
 */
export const resolveGrowthStageVisualKind = (stageId: string): GrowthStageVisualKind => {
  switch (stageId) {
    case 'establishment':
    case 'emergence':
    case 'nursery_germination':
      return 'sprout';
    case 'nursery_cotyledon':
      return 'seedling';
    case 'nursery_hardening':
      return 'hardening';
    case 'vegetative':
    case 'leaf_growth':
    case 'rosette':
    case 'vine_growth':
    case 'stalk_growth':
    case 'nursery_active':
      return 'vegetative';
    case 'flowering':
      return 'flowering';
    case 'head_start':
    case 'head_init':
    case 'head_fill':
      return 'head';
    case 'bulb_init':
    case 'bulb_fill':
    case 'root_thickening':
    case 'root_fill':
    case 'bulk_fill':
      return 'root_bulb';
    case 'fruit_set':
    case 'fruiting':
    case 'fruit_fill':
      return 'fruiting';
    case 'ripening':
    case 'maturity':
    case 'harvest':
    case 'late':
      return 'ripening';
    default:
      return 'vegetative';
  }
};

interface GrowthStageIconProps {
  stageId: string;
  state: TimelineSegmentState;
  size?: 'sm' | 'md';
  className?: string;
}

const GrowthStageIcon: React.FC<GrowthStageIconProps> = ({
  stageId,
  state,
  size = 'sm',
  className = '',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const kind = resolveGrowthStageVisualKind(stageId);
  const isCurrent = state === 'current';
  const isPast = state === 'past';
  const shouldAnimate = isCurrent && !prefersReducedMotion;

  const sizeClass = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  // Color palette adapts cleanly to segment state (active = full botanical colors, past = emerald, future = muted)
  const leafColor = isCurrent
    ? '#10b981'
    : isPast
    ? '#059669'
    : 'currentColor';
  const leafSoftColor = isCurrent
    ? '#34d399'
    : isPast
    ? '#10b981'
    : 'currentColor';
  const soilColor = isCurrent
    ? '#92400e'
    : isPast
    ? '#047857'
    : 'currentColor';
  const petalColor = isCurrent
    ? '#f43f5e'
    : isPast
    ? '#059669'
    : 'currentColor';
  const sunColor = isCurrent
    ? '#f59e0b'
    : isPast
    ? '#10b981'
    : 'currentColor';
  const fruitColor = isCurrent
    ? '#22c55e'
    : isPast
    ? '#059669'
    : 'currentColor';
  const ripeColor = isCurrent
    ? '#ef4444'
    : isPast
    ? '#059669'
    : 'currentColor';
  const rootColor = isCurrent
    ? '#f97316'
    : isPast
    ? '#059669'
    : 'currentColor';

  const baseToneClass = isCurrent
    ? 'text-emerald-600 dark:text-emerald-400'
    : isPast
    ? 'text-emerald-600/80 dark:text-emerald-400/80'
    : 'text-gray-400/75 dark:text-gray-500/75';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`${sizeClass} ${baseToneClass} shrink-0 overflow-visible ${className}`}
    >
      {kind === 'sprout' && (
        <>
          <path
            d="M4 20.5 Q12 17.5 20 20.5"
            stroke={soilColor}
            strokeWidth="2"
            strokeLinecap="round"
            opacity={isCurrent ? 0.8 : 0.7}
          />
          <motion.g
            style={{ originX: 0.5, originY: 1 }}
            animate={
              shouldAnimate
                ? { scale: [0.92, 1.08, 0.92], rotate: [-4, 4, -4] }
                : undefined
            }
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path
              d="M12 19 V11.5"
              stroke={leafColor}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d="M12 13.5 C11.5 9.5 7 8 5.5 11 C7 13.5 10 13.8 12 13.5 Z"
              fill={leafSoftColor}
              stroke={leafColor}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M12 12 C12.5 8 17 6.5 18.5 9.5 C17 12 14 12.3 12 12 Z"
              fill={leafColor}
              stroke={leafColor}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </motion.g>
        </>
      )}

      {kind === 'seedling' && (
        <>
          <path
            d="M5 18.5 H19"
            stroke={soilColor}
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity={isCurrent ? 0.75 : 0.65}
          />
          <path
            d="M12 18.5 L9.5 21.5 M12 18.5 L12 22 M12 18.5 L14.5 21.5"
            stroke={soilColor}
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity={0.7}
          />
          <motion.g
            style={{ originX: 0.5, originY: 1 }}
            animate={
              shouldAnimate
                ? { rotate: [-5, 5, -5], y: [0.4, -0.6, 0.4] }
                : undefined
            }
            transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path
              d="M12 18.5 V8.5"
              stroke={leafColor}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M12 13.5 C9.5 12.5 7 11 6 13 C7.2 15 9.8 14.8 12 13.5 Z"
              fill={leafSoftColor}
              stroke={leafColor}
              strokeWidth="1.1"
            />
            <path
              d="M12 13.5 C14.5 12.5 17 11 18 13 C16.8 15 14.2 14.8 12 13.5 Z"
              fill={leafSoftColor}
              stroke={leafColor}
              strokeWidth="1.1"
            />
            <path
              d="M12 9 C10.4 6.5 11.2 4.5 12 3.5 C12.8 4.5 13.6 6.5 12 9 Z"
              fill={leafColor}
            />
          </motion.g>
        </>
      )}

      {kind === 'vegetative' && (
        <motion.g
          style={{ originX: 0.5, originY: 1 }}
          animate={
            shouldAnimate
              ? { rotate: [-5, 5, -5], scale: [0.97, 1.04, 0.97] }
              : undefined
          }
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M12 21 V6.5"
            stroke={leafColor}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M12 16.5 C9 15.8 6.2 13.8 5 11 C8.2 10.8 10.8 13 12 16.5 Z"
            fill={leafColor}
          />
          <path
            d="M12 15 C15 14.3 17.8 12.3 19 9.5 C15.8 9.3 13.2 11.5 12 15 Z"
            fill={leafSoftColor}
          />
          <path
            d="M12 10.8 C9.8 9.5 8 7.5 7.5 5 C10 5.4 11.5 7.5 12 10.8 Z"
            fill={leafSoftColor}
          />
          <path
            d="M12 9.5 C14.2 8.2 16 6.2 16.5 3.8 C14 4.2 12.5 6.3 12 9.5 Z"
            fill={leafColor}
          />
        </motion.g>
      )}

      {kind === 'hardening' && (
        <>
          <motion.g
            style={{ originX: 0.5, originY: 0.5 }}
            animate={
              shouldAnimate
                ? { rotate: [0, 360], scale: [0.92, 1.08, 0.92] }
                : undefined
            }
            transition={{
              rotate: { duration: 10, repeat: Infinity, ease: 'linear' },
              scale: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' },
            }}
          >
            <circle cx="18" cy="6" r="2.2" fill={sunColor} />
            <path
              d="M18 1.8 V2.9 M18 9.1 V10.2 M13.8 6 H14.9 M21.1 6 H22.2 M15.1 3.1 L15.9 3.9 M20.1 8.1 L20.9 8.9 M20.9 3.1 L20.1 3.9 M15.9 8.1 L15.1 8.9"
              stroke={sunColor}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </motion.g>
          <motion.g
            style={{ originX: 0.5, originY: 1 }}
            animate={shouldAnimate ? { rotate: [-4, 4, -4] } : undefined}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path
              d="M9.5 21 V10.5"
              stroke={leafColor}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d="M9.5 16 C6.8 15 4.8 13.2 4 10.8 C6.8 10.8 8.7 12.8 9.5 16 Z"
              fill={leafColor}
            />
            <path
              d="M9.5 14 C12.2 13 14.2 11.2 15 8.8 C12.2 8.8 10.3 10.8 9.5 14 Z"
              fill={leafSoftColor}
            />
          </motion.g>
        </>
      )}

      {kind === 'flowering' && (
        <>
          <path
            d="M12 21.5 V12.5"
            stroke={leafColor}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M12 18.5 C9.5 17.8 7.8 16.5 7 14.8 C9.2 14.8 11 16 12 18.5 Z"
            fill={leafSoftColor}
          />
          <motion.g
            style={{ originX: 0.5, originY: 0.5 }}
            animate={
              shouldAnimate
                ? { rotate: [-10, 10, -10], scale: [0.93, 1.09, 0.93] }
                : undefined
            }
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            <circle cx="12" cy="4.8" r="2.5" fill={petalColor} opacity={0.92} />
            <circle cx="15.5" cy="7.3" r="2.5" fill={petalColor} opacity={0.92} />
            <circle cx="14.2" cy="11.4" r="2.5" fill={petalColor} opacity={0.92} />
            <circle cx="9.8" cy="11.4" r="2.5" fill={petalColor} opacity={0.92} />
            <circle cx="8.5" cy="7.3" r="2.5" fill={petalColor} opacity={0.92} />
            <circle cx="12" cy="8.5" r="2.2" fill={sunColor} />
          </motion.g>
        </>
      )}

      {kind === 'head' && (
        <motion.g
          style={{ originX: 0.5, originY: 0.55 }}
          animate={
            shouldAnimate
              ? { scale: [0.93, 1.08, 0.93] }
              : undefined
          }
          transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut' }}
        >
          {/* Outer cradling leaves */}
          <path
            d="M12 20 C6.2 19.5 3.5 14.5 5 9.2 C7.8 9.8 9.5 12.2 10 15.5"
            fill={leafColor}
            opacity={0.85}
          />
          <path
            d="M12 20 C17.8 19.5 20.5 14.5 19 9.2 C16.2 9.8 14.5 12.2 14 15.5"
            fill={leafColor}
            opacity={0.85}
          />
          {/* Plump central head */}
          <circle cx="12" cy="12.5" r="5.5" fill={leafSoftColor} stroke={leafColor} strokeWidth="1.5" />
          <path
            d="M9.5 11.5 C10.5 9.5 13.8 9.5 14.5 12 C15 14 12.5 15.5 10.5 14.3"
            stroke={isCurrent ? '#ffffff' : 'currentColor'}
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity={isCurrent ? 0.75 : 0.45}
          />
        </motion.g>
      )}

      {kind === 'root_bulb' && (
        <>
          <path
            d="M3.5 10.5 H20.5"
            stroke={soilColor}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity={0.65}
          />
          <motion.g
            style={{ originX: 0.5, originY: 1 }}
            animate={shouldAnimate ? { rotate: [-5, 5, -5] } : undefined}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path
              d="M12 10.5 L8.5 5 M12 10.5 V3.5 M12 10.5 L15.5 5"
              stroke={leafColor}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </motion.g>
          <motion.path
            d="M7.8 10.8 C7.5 15 9.5 18.5 12 21.2 C14.5 18.5 16.5 15 16.2 10.8 Z"
            fill={rootColor}
            style={{ originX: 0.5, originY: 0.25 }}
            animate={shouldAnimate ? { scale: [0.93, 1.08, 0.93] } : undefined}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
        </>
      )}

      {kind === 'fruiting' && (
        <motion.g
          style={{ originX: 0.5, originY: 0.1 }}
          animate={
            shouldAnimate
              ? { rotate: [-6, 6, -6], scale: [0.96, 1.05, 0.96] }
              : undefined
          }
          transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M12 3.5 V8"
            stroke={leafColor}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M12 6.5 C14.5 4.2 17.2 4.8 17.8 6.8 C15.8 7.8 13.8 7.4 12 6.5 Z"
            fill={leafSoftColor}
          />
          <circle cx="12" cy="14.2" r="5.8" fill={fruitColor} />
          <path
            d="M9.6 12.2 A3.2 3.2 0 0 1 12 10.6"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity={isCurrent ? 0.7 : 0.35}
          />
        </motion.g>
      )}

      {kind === 'ripening' && (
        <>
          <motion.g
            style={{ originX: 0.5, originY: 0.55 }}
            animate={shouldAnimate ? { scale: [0.95, 1.06, 0.95] } : undefined}
            transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path
              d="M11 4.5 V8.5 M8.5 7.5 L11 9 L13.5 7.5"
              stroke={leafColor}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="11" cy="14.5" r="5.6" fill={ripeColor} />
            <path
              d="M8.6 12.6 A3 3 0 0 1 10.8 11"
              stroke="#ffffff"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity={isCurrent ? 0.7 : 0.35}
            />
          </motion.g>
          {/* Harvest golden sparkle */}
          <motion.path
            d="M18.8 3.2 L19.6 5.6 L22 6.4 L19.6 7.2 L18.8 9.6 L18 7.2 L15.6 6.4 L18 5.6 Z"
            fill={sunColor}
            style={{ originX: 0.5, originY: 0.5 }}
            animate={
              shouldAnimate
                ? { scale: [0.7, 1.2, 0.7], opacity: [0.55, 1, 0.55], rotate: [0, 20, 0] }
                : undefined
            }
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          />
        </>
      )}
    </svg>
  );
};

export default GrowthStageIcon;
