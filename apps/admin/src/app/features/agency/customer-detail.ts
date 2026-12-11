import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { CustomerBooking, CustomerProfile, InquirySummary, RecordPage } from '@tuktuk/shared';
import { MessageService } from 'primeng/api';
import { PaginatorModule, type PaginatorState } from 'primeng/paginator';
import { catchError, finalize, map, of, startWith, switchMap } from 'rxjs';
import { ADMIN_API } from '../../core/config/api';
import { apiErrorMessage } from '../../shared/ui/admin-feedback';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../shared/ui/states';
import { StatusBadge } from '../../shared/ui/status-badge';
import { ContactActions } from './contact-actions';

@Component({
  imports: [DatePipe, ReactiveFormsModule, RouterLink, ContactActions, EmptyState, ErrorState, LoadingState, PaginatorModule, PageHeader, StatusBadge],
  templateUrl: './customer-detail.html',
  styleUrl: './agency.css',
})
export class CustomerPage {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly toast = inject(MessageService);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;
  private readonly endpoint = inject(ADMIN_API) + '/admin/customers/' + this.id;
  protected readonly profile = signal<CustomerProfile | null>(null);
  protected readonly loadError = signal('');
  protected readonly saveError = signal('');
  protected readonly saving = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(180)]],
    phone: '', email: ['', [Validators.email, Validators.maxLength(254)]],
  });
  protected readonly history = signal({ kind: 'bookings' as 'bookings' | 'inquiries', page: 1 });
  protected readonly records = toSignal(toObservable(this.history).pipe(
    switchMap(({ kind, page }) => this.http.get<RecordPage<CustomerBooking | InquirySummary>>(this.endpoint + '/' + kind, { params: { page } }).pipe(
      map(data => ({ state: 'ready' as const, data, kind })),
      startWith({ state: 'loading' as const }),
      catchError(error => of({ state: 'error' as const, message: apiErrorMessage(error) })),
    )),
  ), { initialValue: { state: 'loading' as const } });

  constructor() { this.load(); }

  protected load() {
    this.loadError.set('');
    this.saveError.set('');
    this.profile.set(null);
    this.http.get<CustomerProfile>(this.endpoint).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: row => this.setProfile(row),
      error: error => this.loadError.set(apiErrorMessage(error)),
    });
  }

  private setProfile(row: CustomerProfile) {
    this.profile.set(row);
    this.form.reset({ name: row.fullName ?? '', phone: row.phone ?? '', email: row.email ?? '' });
  }

  protected save() {
    const row = this.profile();
    if (!row || row.archivedAt || row.anonymizedAt || this.saving()) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.saving.set(true);
    this.saveError.set('');
    this.http.patch<CustomerProfile>(this.endpoint, { ...this.form.getRawValue(), updatedAt: row.updatedAt }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.saving.set(false)),
    ).subscribe({
      next: saved => {
        this.setProfile(saved);
        this.toast.add({ severity: 'success', summary: 'Customer profile saved' });
      },
      error: error => this.saveError.set(apiErrorMessage(error)),
    });
  }

  protected paginate(event: PaginatorState) {
    this.history.update(value => ({ ...value, page: (event.page ?? 0) + 1 }));
  }

  protected retryHistory() { this.history.update(value => ({ ...value })); }
}
