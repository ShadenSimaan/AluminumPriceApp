import type { Quote } from "../types";
import { QUOTE_STATUSES, STATUS_STYLES, quoteStatus, statusLabel, type QuoteStatus } from "../quote/status";

/** Status chip that is also a dropdown: one click to move a quote from draft to sent to approved. */
export default function QuoteStatusSelect({
  quote,
  onChange,
  className = "",
}: {
  quote: Pick<Quote, "status" | "documentType">;
  onChange: (status: QuoteStatus) => void;
  className?: string;
}) {
  const status = quoteStatus(quote);
  return (
    <select
      aria-label="סטטוס"
      value={status}
      onChange={(event) => onChange(event.target.value as QuoteStatus)}
      onClick={(event) => event.stopPropagation()}
      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold cursor-pointer ${STATUS_STYLES[status]} ${className}`}
    >
      {QUOTE_STATUSES.map((entry) => (
        <option key={entry} value={entry}>
          {statusLabel(entry, quote.documentType)}
        </option>
      ))}
    </select>
  );
}
