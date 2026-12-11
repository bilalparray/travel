import type { Request, RequestHandler } from 'express';
import { authenticationRequired } from '../../errors/http-error.js';
import { parse } from '../../errors/validation.js';
import type { createCarService } from './car.service.js';
import { carId, carQuery, carStatusBody, createCarBody, updateCarBody } from './car.validation.js';

function actor(request: Request) {
  if (!request.admin) throw authenticationRequired();
  return request.admin.id;
}

export function createCarController(service: ReturnType<typeof createCarService>) {
  const list: RequestHandler = async (req, res) => {
    res.json(await service.list(parse(carQuery, req.query)));
  };
  const categories: RequestHandler = async (_req, res) => {
    res.json(await service.categories());
  };
  const get: RequestHandler = async (req, res) => {
    res.json(await service.get(parse(carId, req.params.id)));
  };
  const create: RequestHandler = async (req, res) => {
    const car = await service.create(parse(createCarBody, req.body), actor(req));
    res
      .status(201)
      .location(req.baseUrl + '/' + car.id)
      .json(car);
  };
  const update: RequestHandler = async (req, res) => {
    res.json(
      await service.update(parse(carId, req.params.id), parse(updateCarBody, req.body), actor(req)),
    );
  };
  const status: RequestHandler = async (req, res) => {
    res.json(
      await service.status(
        parse(carId, req.params.id),
        parse(carStatusBody, req.body).status,
        actor(req),
      ),
    );
  };
  return { list, categories, get, create, update, status };
}
