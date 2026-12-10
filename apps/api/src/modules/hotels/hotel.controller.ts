import type { Request, RequestHandler } from 'express';
import { authenticationRequired } from '../../errors/http-error.js';
import { parse } from '../../errors/validation.js';
import type { createHotelService } from './hotel.service.js';
import {
  amenityQuery,
  createHotelBody,
  createRoomBody,
  hotelId,
  hotelListQuery,
  hotelStatusBody,
  roomQuery,
  updateHotelBody,
  updateRoomBody,
} from './hotel.validation.js';

function actor(req: Request) {
  if (!req.admin) throw authenticationRequired();
  return req.admin.id;
}
const hotel = (req: Request) => parse(hotelId, req.params.hotelId);
const room = (req: Request) => parse(hotelId, req.params.roomId);

export function createHotelController(service: ReturnType<typeof createHotelService>) {
  const list: RequestHandler = async (req, res) => {
    res.json(await service.list(parse(hotelListQuery, req.query)));
  };
  const amenities: RequestHandler = async (req, res) => {
    res.json(await service.amenities(parse(amenityQuery, req.query).search));
  };
  const get: RequestHandler = async (req, res) => {
    res.json(await service.get(hotel(req)));
  };
  const create: RequestHandler = async (req, res) => {
    const result = await service.create(parse(createHotelBody, req.body), actor(req));
    res.status(201).location(`${req.baseUrl}/${result.id}`).json(result);
  };
  const update: RequestHandler = async (req, res) => {
    res.json(await service.update(hotel(req), parse(updateHotelBody, req.body), actor(req)));
  };
  const status: RequestHandler = async (req, res) => {
    res.json(await service.status(hotel(req), parse(hotelStatusBody, req.body).status, actor(req)));
  };
  const listRooms: RequestHandler = async (req, res) => {
    const { page, pageSize } = parse(roomQuery, req.query);
    res.json(await service.rooms(hotel(req), page, pageSize));
  };
  const getRoom: RequestHandler = async (req, res) => {
    res.json(await service.getRoom(hotel(req), room(req)));
  };
  const createRoom: RequestHandler = async (req, res) => {
    const result = await service.createRoom(
      hotel(req),
      parse(createRoomBody, req.body),
      actor(req),
    );
    res.status(201).location(`${req.baseUrl}/${result.hotelId}/rooms/${result.id}`).json(result);
  };
  const updateRoom: RequestHandler = async (req, res) => {
    res.json(
      await service.updateRoom(hotel(req), room(req), parse(updateRoomBody, req.body), actor(req)),
    );
  };
  const roomStatus: RequestHandler = async (req, res) => {
    res.json(
      await service.roomStatus(
        hotel(req),
        room(req),
        parse(hotelStatusBody, req.body).status,
        actor(req),
      ),
    );
  };
  return {
    list,
    amenities,
    get,
    create,
    update,
    status,
    listRooms,
    getRoom,
    createRoom,
    updateRoom,
    roomStatus,
  };
}
