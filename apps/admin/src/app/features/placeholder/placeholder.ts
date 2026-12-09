import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EmptyState, PageHeader } from '../../shared/ui/states';

@Component({
  imports: [EmptyState, PageHeader, RouterLink],
  template: `
    <app-page-header [title]="label" />
    @if (missing) {
      <app-empty-state
        icon="pi-compass"
        title="We couldn’t find that page"
        description="Use the sidebar to find a section, or return to the dashboard."
      >
        <a class="admin-text-link" routerLink="/dashboard">Back to dashboard</a>
      </app-empty-state>
    } @else {
      <app-empty-state
        [icon]="icon"
        title="Coming in a future release"
        [description]="label + ' tools are currently unavailable.'"
      />
    }
  `,
})
export class Placeholder {
  private readonly data = inject(ActivatedRoute).snapshot.data;
  readonly label = String(this.data['label']);
  readonly icon = String(this.data['icon'] ?? 'pi-compass');
  readonly missing = this.data['missing'] === true;
}
