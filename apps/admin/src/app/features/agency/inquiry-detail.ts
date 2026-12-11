import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { InquiryDetail, InquiryStatus } from '@tuktuk/shared';
import { MessageService } from 'primeng/api';
import { finalize } from 'rxjs';
import { ADMIN_API } from '../../core/config/api';
import { AdminConfirmation, apiErrorMessage } from '../../shared/ui/admin-feedback';
import { ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { ContactActions } from './contact-actions';

@Component({
  imports: [DatePipe, ReactiveFormsModule, RouterLink, ContactActions, ErrorState, LoadingState, PageHeader, StatusBadge],
  templateUrl: './inquiry-detail.html',
  styleUrl: './agency.css',
})
export class InquiryPage {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly toast = inject(MessageService);
  private readonly confirmations = inject(AdminConfirmation);
  private readonly base = inject(ADMIN_API) + '/admin/inquiries';
  private readonly id = this.route.snapshot.paramMap.get('id');
  protected readonly row = signal<InquiryDetail | null>(null);
  protected readonly loadError = signal('');
  protected readonly saveError = signal('');
  protected readonly busy = signal(false);
  protected readonly createForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(180)]],
    phone: '', email: ['', Validators.email], subject: ['', Validators.maxLength(200)],
    message: ['', [Validators.required, Validators.maxLength(4000)]], source: 'ADMIN',
  });
  protected readonly editForm = this.fb.group({
    status: this.fb.control<InquiryStatus>('NEW'),
    internalAdminNotes: ['', Validators.maxLength(4000)],
  });
  protected readonly creating = !this.id;
  protected readonly customerId = this.route.snapshot.queryParamMap.get('customerId');

  constructor() { this.load(); }

  protected load() {
    if (!this.id) return;
    this.loadError.set('');
    this.saveError.set('');
    this.row.set(null);
    this.http.get<InquiryDetail>(this.base + '/' + this.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: row => this.setRow(row),
      error: error => this.loadError.set(apiErrorMessage(error)),
    });
  }

  private setRow(row: InquiryDetail) {
    this.row.set(row);
    this.editForm.reset({ status: row.status, internalAdminNotes: row.internalAdminNotes ?? '' });
  }

  protected confirmSave(trigger: HTMLElement) {
    const row = this.row();
    if (row && row.status !== 'CLOSED' && this.editForm.controls.status.value === 'CLOSED') {
      this.confirmations.confirm(trigger, 'Close inquiry', 'Close this inquiry? A closed inquiry cannot be reopened.',
        'Close inquiry', () => this.save());
      return;
    }
    this.save();
  }

  private save() {
    const form = this.creating ? this.createForm : this.editForm;
    const row = this.row();
    if (this.busy() || form.invalid || row?.anonymizedAt) {
      form.markAllAsTouched();
      return;
    }
    if (!this.creating && !row) return;
    const request = row
      ? this.http.patch<InquiryDetail>(this.base + '/' + row.id, { updatedAt: row.updatedAt, ...this.editForm.getRawValue() })
      : this.http.post<InquiryDetail>(this.base, {
          ...this.createForm.getRawValue(), ...(this.customerId ? { existingCustomerId: this.customerId } : {}),
        });
    this.busy.set(true);
    this.saveError.set('');
    request.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
      next: saved => {
        this.toast.add({ severity: 'success', summary: row ? 'Inquiry saved' : 'Inquiry created' });
        if (row) this.setRow(saved);
        else void this.router.navigate(['/inquiries', saved.id]);
      },
      error: error => this.saveError.set(apiErrorMessage(error)),
    });
  }
}
