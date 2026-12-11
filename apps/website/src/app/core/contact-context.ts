import { Directive, effect, inject, Injectable, input, signal } from '@angular/core';
import type { ContactContext } from './contact-links';

@Injectable()
export class PageContact {
  private readonly active = signal<{ context: ContactContext } | null>(null);
  readonly current = this.active.asReadonly();

  register(context: ContactContext) {
    const entry = { context };
    this.active.set(entry);
    return () => this.active.update(value => value === entry ? null : value);
  }
}

@Directive({ selector: '[appContactContext]' })
export class ContactContextSource {
  readonly appContactContext = input.required<ContactContext>();
  private readonly contact = inject(PageContact);

  constructor() {
    effect(cleanup => cleanup(this.contact.register(this.appContactContext())));
  }
}
