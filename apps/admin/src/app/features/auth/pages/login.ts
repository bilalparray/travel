import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { firstValueFrom } from 'rxjs';
import { BRAND } from '../../../core/config/brand';
import { AuthService } from '../services/auth.service';

@Component({
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule],
  template: `
    <main class="grid min-h-dvh place-items-center px-4 py-10">
      <section
        aria-labelledby="login-title"
        class="admin-panel w-full max-w-md p-6 shadow-sm sm:p-9"
      >
        <div class="mb-8">
          @if (brand.logoUrl && !logoFailed()) {
            <img
              [src]="brand.logoUrl"
              [alt]="brand.fullName"
              (error)="logoFailed.set(true)"
              class="mb-5 h-10 w-auto max-w-full"
            />
          } @else {
            <p class="mb-5 font-semibold text-[var(--admin-accent)]">{{ brand.fullName }}</p>
          }
          <h1 id="login-title" class="text-2xl font-semibold">Administrator sign-in</h1>
        </div>

        <form [formGroup]="form" (ngSubmit)="submit()" class="grid gap-5" novalidate>
          <div class="grid gap-2">
            <label for="email" class="text-sm font-medium">Email</label>
            <input
              pInputText
              id="email"
              type="email"
              formControlName="email"
              autocomplete="username"
              maxlength="254"
              class="w-full"
              [attr.aria-invalid]="form.controls.email.touched && form.controls.email.invalid"
              [attr.aria-describedby]="
                form.controls.email.touched && form.controls.email.invalid ? 'email-error' : null
              "
            />
            @if (form.controls.email.touched && form.controls.email.invalid) {
              <p id="email-error" class="text-sm text-[var(--badge-danger)]">
                Enter a valid email address.
              </p>
            }
          </div>
          <div class="grid gap-2">
            <label for="password" class="text-sm font-medium">Password</label>
            <div class="flex gap-2">
              <input
                pInputText
                id="password"
                [type]="showPassword() ? 'text' : 'password'"
                formControlName="password"
                autocomplete="current-password"
                maxlength="256"
                class="min-w-0 flex-1"
                [attr.aria-invalid]="
                  form.controls.password.touched && form.controls.password.invalid
                "
                [attr.aria-describedby]="
                  form.controls.password.touched && form.controls.password.invalid
                    ? 'password-error'
                    : null
                "
              />
              <button
                pButton
                type="button"
                severity="secondary"
                [outlined]="true"
                [attr.aria-pressed]="showPassword()"
                aria-controls="password"
                (click)="showPassword.update(toggle)"
              >
                {{ showPassword() ? 'Hide' : 'Show' }}
              </button>
            </div>
            @if (form.controls.password.touched && form.controls.password.invalid) {
              <p id="password-error" class="text-sm text-[var(--badge-danger)]">
                Enter your password.
              </p>
            }
          </div>
          @if (error()) {
            <p role="alert" class="text-sm text-[var(--badge-danger)]">{{ error() }}</p>
          }
          <p-button
            type="submit"
            [label]="loading() ? 'Signing in…' : 'Sign in'"
            styleClass="w-full"
            [loading]="loading()"
            [disabled]="loading()"
          />
        </form>
      </section>
    </main>
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly brand = inject(BRAND);
  readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: ['', [Validators.required, Validators.maxLength(256)]],
  });
  readonly showPassword = signal(false);
  readonly logoFailed = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly toggle = (value: boolean) => !value;

  async submit() {
    if (this.loading()) return;
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    const { email, password } = this.form.getRawValue();
    try {
      await firstValueFrom(this.auth.login(email, password));
      this.form.reset();
      await this.router.navigateByUrl('/dashboard');
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.error.set('Invalid email or password.');
      } else if (error instanceof HttpErrorResponse && error.status === 429) {
        this.error.set('Too many sign-in attempts. Try again later.');
      } else {
        this.error.set('Unable to sign in. Try again.');
      }
    } finally {
      this.loading.set(false);
    }
  }
}
