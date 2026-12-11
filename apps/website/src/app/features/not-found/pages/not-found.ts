import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  imports: [RouterLink],
  template: `
    <div class="site-container py-16">
      <div class="message-box">
        <h1>Page not found</h1>
        <p>This page is unavailable.</p>
        <a routerLink="/" class="button-primary mt-3">Back to home</a>
      </div>
    </div>
  `,
})
export class NotFound {}
