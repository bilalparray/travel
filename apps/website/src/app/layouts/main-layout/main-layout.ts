import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from '../header/header';
import { Footer } from '../footer/footer';

@Component({
  imports: [RouterOutlet, Header, Footer],
  template: `
    <app-header />
    <main class="mx-auto max-w-5xl px-5 py-12">
      <router-outlet />
    </main>
    <app-footer />
  `,
})
export class MainLayout {}
