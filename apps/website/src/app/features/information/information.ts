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
            <p class="long-copy">{{ data.settings.about || data.settings.description || 'Explore published tours, stays and rental vehicles in our travel catalogue.' }}</p>
            <div class="flex flex-wrap gap-3">
              <a class="button-outline" routerLink="/destinations">Explore destinations</a>
              <app-contact-action [settings]="data.settings" />
            </div>
          }
          @case ('contact') {
            <h2>{{ data.settings.name }}</h2>
            @if (data.settings.contactMessage) { <p class="long-copy">{{ data.settings.contactMessage }}</p> }
            @if (data.settings.businessHours) { <p class="long-copy">{{ data.settings.businessHours }}</p> }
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
          @case ('privacy-policy') {
            @if (data.settings.privacyPolicy) {
              <div class="long-copy">{{ data.settings.privacyPolicy }}</div>
            } @else {
            <p>This Privacy Policy explains how {{ data.settings.fullName }} handles personal information when you browse this website, send an inquiry or request travel services.</p>
            <h2>Information we collect</h2>
            <p>When you contact us or submit a booking request, we receive the name, phone number, email address and other information you provide. Travel details may include destinations, travel dates, guest counts, room preferences, pickup and drop-off locations and special requests. Our website also processes technical request information, such as IP addresses, to operate and protect the service.</p>
            <p>Please avoid including payment card details, identity documents, medical information or other unnecessary sensitive information in website forms.</p>
            <h2>How we use your information</h2>
            <ul class="list-disc space-y-2 pl-6">
              <li>Respond to inquiries and discuss travel options with you.</li>
              <li>Review availability, prepare quotations and manage booking requests.</li>
              <li>Communicate about arrangements, changes and support.</li>
              <li>Maintain business records, protect the website against misuse and meet applicable obligations.</li>
            </ul>
            <h2>Sharing information</h2>
            <p>Information may be shared with authorised agency personnel, website service providers and relevant travel suppliers, such as accommodation or transport providers, when needed to deliver the requested services. Information may also be disclosed where legally required.</p>
            <h2>External links, videos and cookies</h2>
            <p>This website may link to WhatsApp, social networks and other external services. When you open these links or choose to play an embedded YouTube video, the external provider may receive technical information and use cookies or similar technologies under its own privacy policy. Website infrastructure may process technical data for security, reliability and delivery.</p>
            <h2>Security and retention</h2>
            <p>Access to customer records is restricted to authorised personnel. We retain information to the extent needed for managing inquiries, bookings, business records, legal obligations and disputes. You may contact us to request a review of information that is no longer required.</p>
            <h2>Your choices and requests</h2>
            <p>You may contact us to ask about your personal information, request correction or deletion, withdraw consent where processing relies on it, or raise a privacy concern. We may need to verify your identity before responding. Applicable legal and record-keeping obligations may affect how a request is handled.</p>
            <h2>Contact and updates</h2>
            <p>For privacy questions or requests, use the <a class="text-link" routerLink="/contact">Contact Us</a> page.</p>
            @if (data.settings.email) { <p>Email: <a class="text-link" [href]="'mailto:' + data.settings.email">{{ data.settings.email }}</a></p> }
            <p>We may update this policy as the website and our services evolve.</p>
            }
          }
          @case ('terms-and-conditions') {
            @if (data.settings.termsAndConditions) {
              <div class="long-copy">{{ data.settings.termsAndConditions }}</div>
            } @else {
            <p>These terms explain how to use the travel website operated by {{ data.settings.fullName }} and how inquiries and booking requests are handled.</p>
            <h2>Travel services and information</h2>
            <p>The website provides information about destinations, tour packages, hotels and rental vehicles. Descriptions, images, itineraries and indicative prices help you explore your options. Please confirm actual availability, inclusions and arrangements with the agency before making travel commitments.</p>
            <h2>Booking requests and confirmation</h2>
            <p>A submitted booking request is a request for availability and a quotation. The receipt and booking reference acknowledge that the request was received. A reservation is confirmed when the agency verifies availability and communicates the agreed arrangements, total price and any applicable conditions.</p>
            <h2>Prices and payments</h2>
            <p>Displayed starting prices are indicative and may vary according to dates, occupancy, group size, selected services and supplier charges. Ask the agency to confirm the final price, included services, taxes, additional charges and payment schedule before accepting a booking. This website does not collect online payments.</p>
            <h2>Changes, cancellations and refunds</h2>
            <p>Changes and cancellations are subject to the applicable booking conditions, supplier arrangements and availability. Any applicable cancellation charges, refund eligibility and refund process should be confirmed with the agency before booking. Contact the agency promptly if you need to change or cancel your plans. Applicable consumer rights continue to apply.</p>
            <h2>Traveller responsibilities</h2>
            <ul class="list-disc space-y-2 pl-6">
              <li>Provide accurate contact information, travel dates and guest details.</li>
              <li>Check any required identification, permits, travel documents and entry requirements.</li>
              <li>Inform the agency of accessibility needs or other requirements relevant to the requested arrangements.</li>
              <li>Follow applicable laws, safety instructions and supplier rules during travel.</li>
            </ul>
            <h2>Travel disruptions and supplier services</h2>
            <p>Weather, road conditions, transport disruptions, local restrictions and supplier availability can affect travel plans. The agency will discuss relevant changes and available options with you. Any remedies or responsibilities will be determined by the agreed booking terms and applicable law.</p>
            <h2>Website use and privacy</h2>
            <p>Use this website for lawful purposes and provide genuine inquiries. Keep your booking reference and contact details secure. For information about handling personal data, read our <a class="text-link" routerLink="/privacy-policy">Privacy Policy</a>.</p>
            <h2>Questions and complaints</h2>
            <p>For booking questions, service concerns or complaints, please <a class="text-link" routerLink="/contact">contact the agency</a> with relevant details and your booking reference, if available.</p>
            @if (data.settings.email) { <p>Email: <a class="text-link" [href]="'mailto:' + data.settings.email">{{ data.settings.email }}</a></p> }
            }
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
