import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AmenityOption,
  CreateHotelRequest,
  CreateRoomCategoryRequest,
  HotelDetails,
  HotelListQuery,
  HotelPageResult,
  HotelStatusRequest,
  RoomCategoryDetails,
  RoomCategoryPage,
  UpdateHotelRequest,
  UpdateRoomCategoryRequest,
} from '@tuktuk/shared';
import { ADMIN_API } from '../../core/config/api';

@Injectable({ providedIn: 'root' })
export class HotelService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(ADMIN_API)}/admin/hotels`;
  list({ search, status, destinationId, category, ...query }: HotelListQuery) {
    return this.http.get<HotelPageResult>(this.base, {
      params: {
        ...query,
        ...(search ? { search } : {}),
        ...(status ? { status } : {}),
        ...(destinationId ? { destinationId } : {}),
        ...(category ? { category } : {}),
      },
    });
  }
  amenities(search: string) {
    return this.http.get<AmenityOption[]>(this.base + '/amenities', {
      params: search ? { search } : {},
    });
  }
  hotel(id: string) {
    return this.http.get<HotelDetails>(this.hotelUrl(id));
  }
  create(body: CreateHotelRequest) {
    return this.http.post<HotelDetails>(this.base, body);
  }
  update(id: string, body: UpdateHotelRequest) {
    return this.http.patch<HotelDetails>(this.hotelUrl(id), body);
  }
  status(id: string, body: HotelStatusRequest) {
    return this.http.patch<HotelDetails>(this.hotelUrl(id) + '/status', body);
  }
  rooms(hotelId: string, page = 1) {
    return this.http.get<RoomCategoryPage>(this.roomsUrl(hotelId), { params: { page } });
  }
  room(hotelId: string, roomId: string) {
    return this.http.get<RoomCategoryDetails>(this.roomUrl(hotelId, roomId));
  }
  createRoom(hotelId: string, body: CreateRoomCategoryRequest) {
    return this.http.post<RoomCategoryDetails>(this.roomsUrl(hotelId), body);
  }
  updateRoom(hotelId: string, roomId: string, body: UpdateRoomCategoryRequest) {
    return this.http.patch<RoomCategoryDetails>(this.roomUrl(hotelId, roomId), body);
  }
  roomStatus(hotelId: string, roomId: string, body: HotelStatusRequest) {
    return this.http.patch<RoomCategoryDetails>(this.roomUrl(hotelId, roomId) + '/status', body);
  }
  private hotelUrl(id: string) {
    return this.base + '/' + encodeURIComponent(id);
  }
  private roomsUrl(hotelId: string) {
    return this.hotelUrl(hotelId) + '/rooms';
  }
  private roomUrl(hotelId: string, roomId: string) {
    return this.roomsUrl(hotelId) + '/' + encodeURIComponent(roomId);
  }
}
