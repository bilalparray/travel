import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CarCategoryOption,
  CarDetails,
  CarListQuery,
  CarPage,
  ChangeCarStatusRequest,
  CreateCarRequest,
  UpdateCarRequest,
  CarListItem,
} from '@tuktuk/shared';
import { ADMIN_API } from '../../core/config/api';

export const pricingLabels = {
  ON_REQUEST: 'Price on request',
  PER_DAY: 'Per day',
  PER_KILOMETRE: 'Per kilometre',
  FIXED_TRIP: 'Fixed trip',
};
const basisLabels = {
  ON_REQUEST: '',
  PER_DAY: ' per day',
  PER_KILOMETRE: ' per kilometre',
  FIXED_TRIP: ' per trip',
};
export function carPrice(car: CarListItem) {
  return car.price
    ? 'From ' + car.price.currencyCode + ' ' + car.price.amount + basisLabels[car.pricingType]
    : pricingLabels.ON_REQUEST;
}

@Injectable({ providedIn: 'root' })
export class CarService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(ADMIN_API) + '/admin/cars';
  list({ search, status, minSeats, vehicleCategoryId, ...paging }: CarListQuery) {
    return this.http.get<CarPage>(this.base, {
      params: {
        ...paging,
        ...(search && { search }),
        ...(status && { status }),
        ...(minSeats && { minSeats }),
        ...(vehicleCategoryId && { vehicleCategoryId }),
      },
    });
  }
  categories() {
    return this.http.get<CarCategoryOption[]>(this.base + '/categories');
  }
  get(id: string) {
    return this.http.get<CarDetails>(this.base + '/' + id);
  }
  create(body: CreateCarRequest) {
    return this.http.post<CarDetails>(this.base, body);
  }
  update(id: string, body: UpdateCarRequest) {
    return this.http.patch<CarDetails>(this.base + '/' + id, body);
  }
  status(id: string, body: ChangeCarStatusRequest) {
    return this.http.patch<CarDetails>(this.base + '/' + id + '/status', body);
  }
}
