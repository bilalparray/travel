import { Component, inject } from '@angular/core';
import { AuthService } from '../../auth/services/auth.service';
import { EmptyState, PageHeader } from '../../../shared/ui/states';

@Component({
  imports: [PageHeader, EmptyState],
  template: `
    <app-page-header title="Dashboard" description="Manage your travel catalogue and operations." />
    <section class="dashboard-welcome" aria-labelledby="welcome-title">
      <h2 id="welcome-title">Welcome, {{ admin()?.displayName }}</h2>
    </section>
    <section class="dashboard-summary" aria-label="Agency summary">
      @for (card of summary; track card.label) {
        <article class="admin-panel dashboard-card">
          <span [class]="'admin-symbol pi ' + card.icon" aria-hidden="true"></span>
          <h2>{{ card.label }}</h2>
          <p>Totals unavailable</p>
        </article>
      }
    </section>
    <div class="dashboard-details">
      <section class="admin-panel" aria-labelledby="recent-heading">
        <h2 id="recent-heading">Recent bookings</h2>
        <app-empty-state
          icon="pi-calendar"
          title="Booking activity is unavailable"
          description="Recent bookings will appear here when the dashboard is connected to booking data."
        />
      </section>
      <section class="admin-panel dashboard-actions" aria-labelledby="actions-heading">
        <h2 id="actions-heading">Quick actions</h2>
        <p>Available when catalogue management launches.</p>
        @for (action of actions; track action) {
          <button type="button" class="admin-action" disabled>
            <span class="pi pi-plus" aria-hidden="true"></span>{{ action }}
          </button>
        }
      </section>
    </div>
  `,
})
export class Dashboard {
  protected readonly admin = inject(AuthService).admin;
  protected readonly summary = [
    { label: 'Packages', icon: 'pi-briefcase' },
    { label: 'Hotels', icon: 'pi-building' },
    { label: 'Cars', icon: 'pi-car' },
    { label: 'Bookings', icon: 'pi-calendar' },
  ];
  protected readonly actions = ['Add a package', 'Add a hotel', 'Add a car'];
}
