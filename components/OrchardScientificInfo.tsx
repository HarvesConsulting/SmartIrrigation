import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, ExternalLink, Info } from 'lucide-react';
import type { OrchardCropId } from '../types';
import {
  getOrchardScientificNotes,
  ORCHARD_PRIMARY_REFERENCES,
} from '../constants/orchardCrops';
import { useLanguage } from '../contexts/LanguageContext';

interface OrchardScientificInfoProps {
  cropId?: OrchardCropId;
  compact?: boolean;
  defaultExpanded?: boolean;
}

const OrchardScientificInfo: React.FC<OrchardScientificInfoProps> = ({
  cropId = 'apple',
  compact = false,
  defaultExpanded = false,
}) => {
  const { lang, t } = useLanguage();
  const [openNotes, setOpenNotes] = useState(defaultExpanded);
  const [openRefs, setOpenRefs] = useState(false);

  const notes = getOrchardScientificNotes(cropId, lang);

  return (
    <div className="space-y-2.5">
      {/* Scientific Agronomic Recommendations */}
      <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenNotes((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-emerald-100/40 dark:hover:bg-emerald-900/20 transition-colors"
        >
          <span className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
            <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {t(
              'Агрономічні рекомендації та застереження для саду',
              'Orchard agronomic recommendations & caveats'
            )}
          </span>
          {openNotes ? (
            <ChevronUp className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
          )}
        </button>

        {openNotes && (
          <div className={`px-3.5 pb-3.5 space-y-2 border-t border-emerald-200/60 dark:border-emerald-800/50 pt-2.5 ${compact ? 'text-[11px]' : 'text-xs'}`}>
            <ul className="space-y-1.5 text-gray-700 dark:text-gray-300 leading-relaxed list-disc pl-4">
              {notes.map((note) => (
                <li key={note.id}>
                  <span className="font-bold text-gray-900 dark:text-white">{note.title}: </span>
                  {note.body}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Primary Scientific Sources */}
      <div className="rounded-2xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-800/40 overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenRefs((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-gray-100/70 dark:hover:bg-gray-800/70 transition-colors"
        >
          <span className="flex items-center gap-2 text-xs font-bold text-gray-800 dark:text-gray-200">
            <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            {t('Першоджерела (FAO-56, Rallo et al., OMAFRA)', 'Primary scientific references (FAO-56, Rallo et al., OMAFRA)')}
          </span>
          {openRefs ? (
            <ChevronUp className="w-4 h-4 text-gray-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
          )}
        </button>

        {openRefs && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-gray-200/70 dark:border-gray-700/70 space-y-2">
            {ORCHARD_PRIMARY_REFERENCES.map((ref) => (
              <div
                key={ref.id}
                className="flex items-start justify-between gap-2 text-[11px] leading-snug"
              >
                <div className="min-w-0">
                  <div className="font-bold text-gray-900 dark:text-white">
                    {lang === 'en' ? ref.titleEn : ref.titleUk}
                  </div>
                  <div className="text-gray-500 dark:text-gray-400">
                    {ref.citation}
                  </div>
                </div>
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-blue-600 dark:text-blue-400 font-bold hover:border-blue-400 shrink-0"
                >
                  <span>{t('Джерело', 'Source')}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default OrchardScientificInfo;
