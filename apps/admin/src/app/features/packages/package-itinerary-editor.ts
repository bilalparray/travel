import { Component, input } from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  type ValidatorFn,
} from '@angular/forms';
import { PACKAGE_COLLECTION_LIMIT, type PackageItineraryInput } from '@tuktuk/shared';

export const requiredText =
  (max: number): ValidatorFn =>
  (control) => {
    const value = String(control.value ?? '').trim();
    return value && value.length <= max && !value.includes('\0') ? null : { text: true };
  };

export function itineraryDay(value?: PackageItineraryInput) {
  return new FormGroup({
    id: new FormControl<string | undefined>(value?.id, { nonNullable: true }),
    title: new FormControl(value?.title ?? '', {
      nonNullable: true,
      validators: [requiredText(180)],
    }),
    description: new FormControl(value?.description ?? '', {
      nonNullable: true,
      validators: [requiredText(4000)],
    }),
    destinationId: new FormControl(value?.destinationId ?? '', { nonNullable: true }),
  });
}
export type ItineraryForm = FormArray<ReturnType<typeof itineraryDay>>;

@Component({
  selector: 'app-package-itinerary-editor',
  imports: [ReactiveFormsModule],
  styleUrl: './packages.css',
  template: `
    <p>
      Complete {{ duration() + 1 }} itinerary {{ duration() === 0 ? 'day' : 'days' }} before
      publishing.
    </p>
    <ol class="package-days">
      @for (day of days().controls; track day; let index = $index) {
        <li [formGroup]="day">
          <h3>Day {{ index + 1 }}</h3>
          <div class="package-fields">
            <label
              >Day {{ index + 1 }} title (required)
              <input
                maxlength="180"
                formControlName="title"
                [attr.aria-invalid]="day.controls.title.touched && day.controls.title.invalid"
              />
              @if (day.controls.title.touched && day.controls.title.invalid) {
                <small class="package-error">Enter a title.</small>
              }
            </label>
            <label
              >Day {{ index + 1 }} destination
              <select formControlName="destinationId">
                <option value="">No destination</option>
                @for (destination of destinations(); track destination.id) {
                  <option [value]="destination.id">{{ destination.name }}</option>
                }
              </select>
            </label>
            <label class="package-wide"
              >Day {{ index + 1 }} description (required)
              <textarea
                rows="3"
                maxlength="4000"
                formControlName="description"
                [attr.aria-invalid]="
                  day.controls.description.touched && day.controls.description.invalid
                "
              ></textarea>
              @if (day.controls.description.touched && day.controls.description.invalid) {
                <small class="package-error">Enter a description.</small>
              }
            </label>
          </div>
          <div class="package-actions">
            <button
              class="admin-action"
              type="button"
              [disabled]="index === 0"
              (click)="move(index, -1)"
            >
              Move day up
            </button>
            <button
              class="admin-action"
              type="button"
              [disabled]="index === days().length - 1"
              (click)="move(index, 1)"
            >
              Move day down
            </button>
            <button class="admin-action" type="button" (click)="remove(index)">Remove day</button>
          </div>
        </li>
      } @empty {
        <li>No itinerary days.</li>
      }
    </ol>
    <button class="admin-action" type="button" [disabled]="days().length >= limit" (click)="add()">
      Add day
    </button>
  `,
})
export class PackageItineraryEditor {
  readonly days = input.required<ItineraryForm>();
  readonly destinations = input.required<readonly { id: string; name: string }[]>();
  readonly duration = input.required<number>();
  protected readonly limit = PACKAGE_COLLECTION_LIMIT;
  protected add() {
    this.days().push(itineraryDay());
    this.days().markAsDirty();
  }
  protected remove(index: number) {
    this.days().removeAt(index);
    this.days().markAsDirty();
  }
  protected move(index: number, offset: number) {
    const days = this.days();
    const current = days.at(index);
    days.removeAt(index);
    days.insert(index + offset, current);
    days.markAsDirty();
  }
}
