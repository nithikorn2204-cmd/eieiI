import {Check} from 'lucide-react';
import {CUSTOMER_STATUS_LABELS, CUSTOMER_STATUS_ORDER} from '../lib/labels.ts';
import type {RepairStatus} from '../types.ts';

interface RepairStatusStepperProps {
  status: RepairStatus;
}

export function RepairStatusStepper({status}: RepairStatusStepperProps) {
  if (status === 'cancelled') {
    return (
      <p className="text-sm font-medium text-rose-400">
        สถานะปัจจุบัน: {CUSTOMER_STATUS_LABELS.cancelled}
      </p>
    );
  }

  const currentIdx = CUSTOMER_STATUS_ORDER.indexOf(status);

  return (
    <ol className="grid grid-cols-1 gap-3 sm:grid-cols-5 sm:gap-0" aria-label="ขั้นตอนสถานะการซ่อม">
      {CUSTOMER_STATUS_ORDER.map((step, index) => {
        const isDone = index < currentIdx;
        const isCurrent = index === currentIdx;
        return (
          <li key={step} className="relative flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
            <div className="flex w-full items-center">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors ${
                  isDone
                    ? 'border-blue-500 bg-blue-600 text-white'
                    : isCurrent
                      ? 'border-sky-400 bg-slate-950 text-sky-400'
                      : 'border-slate-700 bg-slate-950 text-slate-500'
                }`}
              >
                {isDone ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : index + 1}
              </span>
              {index < CUSTOMER_STATUS_ORDER.length - 1 && (
                <div
                  className={`hidden h-px flex-1 sm:block ${
                    index < currentIdx ? 'bg-blue-500' : 'bg-slate-800'
                  }`}
                />
              )}
            </div>
            <span
              className={`text-xs leading-snug sm:pr-3 ${
                isCurrent
                  ? 'font-semibold text-white'
                  : isDone
                    ? 'font-medium text-slate-300'
                    : 'text-slate-500'
              }`}
            >
              {CUSTOMER_STATUS_LABELS[step]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
