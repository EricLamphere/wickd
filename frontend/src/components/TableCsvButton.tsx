// DataTable's Download CSV: saves the table's rows to a file through the export dialog (the
// desktop webview has no download manager). Hidden outside a project, which the export needs.
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { toCsv } from '../lib/csv';
import { ExportChartModal } from '../routes/Project/Metrics/chartMenu/ExportChartModal';
import { chartFileName } from '../routes/Project/Metrics/lib/chartExport';

interface TableCsvButtonProps {
  columns: string[];
  rows: unknown[][];
  /** what the rows are, for the suggested file name */
  name: string;
  className: string;
}

export function TableCsvButton({ columns, rows, name, className }: TableCsvButtonProps) {
  const projectId = Number(useParams<{ projectId: string }>().projectId);
  const [open, setOpen] = useState(false);
  if (!projectId) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className={className} title="Download these rows as CSV">
        <Download size={12} /><span>CSV</span>
      </button>
      {open && createPortal(
        // React events bubble through portals: keep the dialog's from reaching the table's ancestors
        <div onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
          <ExportChartModal projectId={projectId} format="csv" defaultName={chartFileName([name])}
            render={async () => ({ content: `${toCsv(columns, rows)}\n`, encoding: 'utf8' })}
            onClose={() => setOpen(false)} />
        </div>,
        document.body,
      )}
    </>
  );
}
