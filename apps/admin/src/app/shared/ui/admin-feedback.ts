import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ConfirmationService, MessageService } from 'primeng/api';

export function apiErrorMessage(error: unknown, fallback = 'The request failed. Please try again.'): string {
  if (!(error instanceof HttpErrorResponse) || error.status >= 500) return fallback;
  const message: unknown = error.error?.error?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
}

@Injectable({ providedIn: 'root' })
export class AdminNotifications {
  private readonly messages = inject(MessageService);

  show(severity: 'success' | 'error' | 'warn' | 'info', summary: string, detail?: string) {
    this.messages.add({ severity, summary, detail });
  }
}

@Injectable({ providedIn: 'root' })
export class AdminConfirmation {
  private readonly confirmation = inject(ConfirmationService);

  confirm(
    trigger: HTMLElement,
    title: string,
    message: string,
    action: string,
    accept: () => void,
  ) {
    this.confirmation.confirm({
      target: trigger,
      header: title,
      message,
      acceptLabel: action,
      rejectLabel: 'Cancel',
      defaultFocus: 'reject',
      accept,
    });
  }
}
