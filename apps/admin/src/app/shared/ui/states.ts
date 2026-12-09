import { Component, input, output } from '@angular/core';
import { SkeletonModule } from 'primeng/skeleton';

@Component({
  selector: 'app-page-header',
  template: `
    <header class="admin-page-heading">
      <div>
        <h1>{{ title() }}</h1>
        @if (description()) {
          <p>{{ description() }}</p>
        }
      </div>
      <div class="admin-page-actions"><ng-content /></div>
    </header>
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly description = input('');
}

@Component({
  selector: 'app-empty-state',
  template: `
    <section class="admin-state">
      <span [class]="'admin-symbol pi ' + icon()" aria-hidden="true"></span>
      <h2>{{ title() }}</h2>
      <p>{{ description() }}</p>
      <ng-content />
    </section>
  `,
})
export class EmptyState {
  readonly icon = input('pi-inbox');
  readonly title = input.required<string>();
  readonly description = input.required<string>();
}

@Component({
  selector: 'app-loading-state',
  imports: [SkeletonModule],
  template: `
    <div [class.admin-state]="mode() === 'page'" role="status">
      @if (mode() === 'table') {
        <span class="sr-only">{{ label() }}</span>
        <div class="grid gap-3" aria-hidden="true">
          @for (row of rows; track row) {
            <p-skeleton height="2.75rem" />
          }
        </div>
      } @else {
        <span class="pi pi-spin pi-spinner" aria-hidden="true"></span> {{ label() }}
      }
    </div>
  `,
})
export class LoadingState {
  readonly mode = input<'page' | 'inline' | 'table'>('page');
  readonly label = input('Loading…');
  protected readonly rows = [1, 2, 3, 4];
}

@Component({
  selector: 'app-error-state',
  template: `
    <section class="admin-state">
      <p role="alert">{{ message() }}</p>
      @if (canRetry()) {
        <button type="button" class="admin-action" (click)="retry.emit()">Try again</button>
      }
    </section>
  `,
})
export class ErrorState {
  readonly message = input('Something went wrong. Please try again.');
  readonly canRetry = input(false);
  readonly retry = output<void>();
}
