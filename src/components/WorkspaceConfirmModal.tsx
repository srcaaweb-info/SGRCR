import React from 'react';
import { FileSpreadsheet, FolderOpen, AlertCircle, X, CheckCircle2 } from 'lucide-react';

interface WorkspaceConfirmModalProps {
  isOpen: boolean;
  title: string;
  authorName: string;
  referenceId?: string;
  fileName?: string;
  spreadsheetTitle?: string;
  folderName?: string;
  includeEmail?: boolean;
  isSubmitting?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const WorkspaceConfirmModal: React.FC<WorkspaceConfirmModalProps> = ({
  isOpen,
  title,
  authorName,
  referenceId,
  fileName,
  spreadsheetTitle = 'SGRCR Manuscript Submission Log',
  folderName = 'SGRCR Manuscript Submissions',
  includeEmail = false,
  isSubmitting = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-[#ffffff] border-2 border-[#781f1d]/30 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-5 py-4 bg-[#1f0707] text-[#ffffff] flex items-center justify-between border-b border-[#421413]">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            <h4 className="font-serif font-bold text-base">
              Confirm Google Sheets &amp; Drive Log
            </h4>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="p-1 rounded-lg text-[#cfb6b3] hover:text-[#ffffff] hover:bg-[#421413] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs sm:text-sm text-[#421413]">
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-amber-950">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              This action will add a new submission record to your Google Sheet and upload files into your Google Drive folder
              {includeEmail ? ', alongside sending via Gmail SMTP' : ''}.
            </p>
          </div>

          <div className="border border-gray-200 rounded-xl divide-y divide-gray-200 bg-gray-50/70 text-xs">
            {referenceId && (
              <div className="p-3 flex justify-between gap-3">
                <span className="font-bold text-[#581e1d]">Reference ID:</span>
                <span className="font-mono font-bold text-[#1f0707]">{referenceId}</span>
              </div>
            )}
            <div className="p-3 flex justify-between gap-3">
              <span className="font-bold text-[#581e1d]">Author:</span>
              <span className="font-semibold text-[#1f0707] text-right">{authorName}</span>
            </div>
            <div className="p-3 flex justify-between gap-3">
              <span className="font-bold text-[#581e1d] shrink-0">Manuscript Title:</span>
              <span className="font-serif font-bold text-[#1f0707] text-right line-clamp-2">{title}</span>
            </div>
            <div className="p-3 flex justify-between gap-3">
              <span className="font-bold text-[#581e1d] flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                Google Sheet:
              </span>
              <span className="font-semibold text-emerald-900 text-right">{spreadsheetTitle}</span>
            </div>
            <div className="p-3 flex justify-between gap-3">
              <span className="font-bold text-[#581e1d] flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                Google Drive Folder:
              </span>
              <span className="font-semibold text-[#1f0707] text-right">{folderName}</span>
            </div>
            <div className="p-3 flex justify-between gap-3">
              <span className="font-bold text-[#581e1d]">Files to Upload:</span>
              <span className="text-[#1f0707] text-right">
                {fileName ? `${fileName} + Submission Dossier (.txt)` : 'Submission Dossier (.txt)'}
              </span>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-gray-50 border-t border-gray-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 bg-[#ffffff] hover:bg-gray-100 border border-gray-300 text-[#421413] font-bold text-xs rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#781f1d] hover:bg-[#421413] text-[#ffffff] font-bold text-xs rounded-xl transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{isSubmitting ? 'Saving Log...' : 'Confirm & Save to Sheets & Drive'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
