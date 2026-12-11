import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { PublicSettings } from '@tuktuk/shared';
import { map } from 'rxjs';
import { information, type InformationKey } from '../../core/catalogue';
import { Breadcrumbs, ContactAction } from '../../shared/catalogue-ui';
import { InquiryForm } from './inquiry-form';
import { callLink, whatsAppLink } from '../../core/contact-links';

@Component({
  imports: [RouterLink, Breadcrumbs, ContactAction, InquiryForm],
  template: `
    @let data = view();
    <div class="page-intro">
      <div class="site-container">
        <app-breadcrumbs [current]="titles[data.key]" />
        <h1>{{ titles[data.key] }}</h1>
      </div>
    </div>
    <div class="site-container py-10">
      <section class="detail-section max-w-3xl">
        @switch (data.key) {
          @case ('about') {
            <h2>{{ data.settings.name }}</h2>
            @if (data.settings.fullName !== data.settings.name) { <p>{{ data.settings.fullName }}</p> }
            <p>{{ data.settings.tagline }}</p>
            <p>Explore published tours, stays and rental vehicles in our travel catalogue.</p>
            <div class="flex flex-wrap gap-3">
              <a class="button-outline" routerLink="/destinations">Explore destinations</a>
              <app-contact-action [settings]="data.settings" />
            </div>
          }
          @case ('contact') {
            <h2>{{ data.settings.name }}</h2>
            @if (
              data.settings.email ||
              data.settings.phone ||
              data.settings.whatsapp ||
              data.settings.address
            ) {
              <dl class="spec-grid">
                @if (data.settings.email) {
                  <div>
                    <dt>Email</dt>
                    <dd>
                      <a class="text-link" [href]="'mailto:' + data.settings.email">{{
                        data.settings.email
                      }}</a>
                    </dd>
                  </div>
                }
                @if (call(data.settings.phone); as url) {
                  <div>
                    <dt>Phone</dt>
                    <dd>
                      <a class="text-link" [href]="url">{{
                        data.settings.phone
                      }}</a>
                    </dd>
                  </div>
                }
                @if (whatsapp(data.settings.whatsapp); as url) {
                  <div>
                    <dt>WhatsApp</dt>
                    <dd>
                      <a
                        class="text-link"
                        [href]="url"
                        target="_blank"
                        rel="noopener noreferrer"
                        >Chat on WhatsApp ↗</a
                      >
                    </dd>
                  </div>
                }
                @if (data.settings.address) {
                  <div>
                    <dt>Address</dt>
                    <dd class="long-copy">{{ data.settings.address }}</dd>
                  </div>
                }
              </dl>
            } @else {
              <p>Contact details are pending agency configuration.</p>
            }
            <ul class="flex flex-wrap gap-4">
              @if (data.settings.socialLinks.facebook; as url) {
                <li>
                  <a class="text-link" [href]="url" target="_blank" rel="noopener noreferrer"
                    >Facebook ↗</a
                  >
                </li>
              }
              @if (data.settings.socialLinks.instagram; as url) {
                <li>
                  <a class="text-link" [href]="url" target="_blank" rel="noopener noreferrer"
                    >Instagram ↗</a
                  >
                </li>
              }
              @if (data.settings.socialLinks.youtube; as url) {
                <li>
                  <a class="text-link" [href]="url" target="_blank" rel="noopener noreferrer"
                    >YouTube ↗</a
                  >
                </li>
              }
            </ul>
          }
          @default {
            <div class="message-box">
              <h2>Development placeholder</h2>
              <p>
                The agency’s approved {{ titles[data.key].toLowerCase() }} will be added before
                launch.
              </p>
            </div>
          }
        }
      </section>
      @if (data.key === 'contact') { <app-inquiry-form /> }
    </div>
  `,
})
export class InformationPage {
  protected readonly call = callLink;
  protected readonly whatsapp = whatsAppLink;
  protected readonly titles = information;
  protected readonly view = toSignal(
    inject(ActivatedRoute).data.pipe(
      map(
        (data) =>
          data['view'] as {
            key: InformationKey;
            settings: PublicSettings;
          },
      ),
    ),
    { requireSync: true },
  );
}
