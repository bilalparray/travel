import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { type AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { normalizeCustomerPhone } from '@tuktuk/shared';
import { PublicApi } from '../../core/public-api';

@Component({
  selector: 'app-inquiry-form',
  imports: [ReactiveFormsModule, RouterLink],
  styles: ['[role="alert"] { color: #b91c1c; font-weight: 600; }'],
  template: `
    <section class="mt-6 p-5 sm:p-8" aria-labelledby="inquiry-heading">
      <h2 id="inquiry-heading" class="text-2xl font-semibold">Send an inquiry</h2>
      @if (received()) {
        <p role="status" class="mt-4">Your inquiry was received. Thank you for getting in touch.</p>
        <button class="text-link mt-4" type="button" (click)="received.set(false)">Send another inquiry</button>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" class="mt-4" novalidate>
          <fieldset [disabled]="pending()" class="grid min-w-0 gap-4 sm:grid-cols-2">
            <legend class="mb-4">Enter a phone number or email so the agency can respond.</legend>
            <label class="grid gap-1">Name
              <input class="rounded border px-3 py-2" autocomplete="name" maxlength="180" formControlName="name" required [attr.aria-invalid]="show('name')" />
              @if (show('name')) { <span role="alert">Enter your name.</span> }
            </label>
            <label class="grid gap-1">Mobile number
              <input class="rounded border px-3 py-2" type="tel" autocomplete="tel" maxlength="64" formControlName="phone" [attr.aria-invalid]="show('phone')" />
              @if (show('phone')) { <span role="alert">Enter a 10-digit Indian mobile number or an international number starting with +.</span> }
            </label>
            <label class="grid gap-1">Email
              <input class="rounded border px-3 py-2" type="email" autocomplete="email" maxlength="254" formControlName="email" [attr.aria-invalid]="show('email')" />
              @if (show('email')) { <span role="alert">Enter a valid email address.</span> }
            </label>
            <label class="grid gap-1">Subject (optional)
              <input class="rounded border px-3 py-2" maxlength="200" formControlName="subject" />
            </label>
            @if (form.hasError('channel') && (attempted() || (form.controls.phone.touched && form.controls.email.touched))) {
              <p role="alert" class="sm:col-span-2">Provide a phone number or email.</p>
            }
            <label class="grid gap-1 sm:col-span-2">Message
              <textarea class="rounded border px-3 py-2" rows="5" maxlength="4000" formControlName="message" required [attr.aria-invalid]="show('message')"></textarea>
              @if (show('message')) { <span role="alert">Enter your message.</span> }
            </label>
            <p class="text-sm sm:col-span-2">Read the <a class="text-link" routerLink="/privacy-policy">privacy policy</a> for how we handle your details.</p>
            @if (error()) { <p role="alert" class="sm:col-span-2">{{ error() }}</p> }
            <button class="button-primary justify-self-start" type="submit">{{ pending() ? 'Sending…' : 'Send inquiry' }}</button>
          </fieldset>
        </form>
      }
    </section>
  `,
})
export class InquiryForm {
  private readonly api = inject(PublicApi);
  private readonly destroy = inject(DestroyRef);
  private attempt?: { key: string; payload: string };
  protected readonly pending = signal(false);
  protected readonly received = signal(false);
  protected readonly error = signal('');
  protected readonly attempted = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.pattern(/[\s\S]*\S[\s\S]*/), Validators.required, Validators.maxLength(180)]],
    phone: ['', (control: AbstractControl<string>) => !control.value.trim() || normalizeCustomerPhone(control.value) ? null : { phone: true }],
    email: ['', [Validators.email, Validators.maxLength(254)]],
    subject: ['', Validators.maxLength(200)],
    message: ['', [Validators.pattern(/[\s\S]*\S[\s\S]*/), Validators.required, Validators.maxLength(4000)]],
  }, {
    validators: control => control.value.phone.trim() || control.value.email.trim() ? null : { channel: true },
  });

  protected show(field: keyof typeof this.form.controls) {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || this.attempted());
  }

  protected submit() {
    if (this.pending() || this.received()) return;
    this.attempted.set(true);
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const input = { name: value.name.trim(), message: value.message.trim(), subject: value.subject.trim(),
      phone: normalizeCustomerPhone(value.phone) ?? '', email: value.email.trim().toLowerCase() };
    const payload = JSON.stringify(input);
    if (this.attempt?.payload !== payload) this.attempt = { payload, key: globalThis.crypto.randomUUID() };
    this.pending.set(true);
    this.error.set('');
    this.api.sendInquiry(input, this.attempt.key).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.pending.set(false)),
    ).subscribe({
      next: () => {
        this.received.set(true);
        this.form.reset();
        this.attempted.set(false);
        this.attempt = undefined;
      },
      error: (error: unknown) => {
        const rateLimited = error instanceof HttpErrorResponse && error.status === 429;
        this.error.set(rateLimited ? 'Please wait a minute before trying again.' :
          'We could not confirm receipt. You can retry with the same details.');
      },
    });
  }
}
