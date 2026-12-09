import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  imports: [RouterLink],
  template: `
    <h1 class="text-3xl font-semibold">Page not found</h1>
    <a routerLink="/" class="mt-4 inline-block underline">Back to home</a>
  `,
})
export class NotFound {}
