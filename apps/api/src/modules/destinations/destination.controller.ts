import type { Request, RequestHandler } from 'express';
import { authenticationRequired } from '../../errors/http-error.js';
import { parse } from '../../errors/validation.js';
import type { createDestinationService } from './destination.service.js';
import {
  createBody,
  destinationId,
  listQuery,
  statusBody,
  updateBody,
} from './destination.validation.js';

function actor(request: Request) {
  if (!request.admin) throw authenticationRequired();
  return request.admin.id;
}

export function createDestinationController(service: ReturnType<typeof createDestinationService>) {
  const list: RequestHandler = async (request, response) => {
    response.json(await service.list(parse(listQuery, request.query)));
  };
  const get: RequestHandler = async (request, response) => {
    response.json(await service.get(parse(destinationId, request.params.id)));
  };
  const create: RequestHandler = async (request, response) => {
    const row = await service.create(parse(createBody, request.body), actor(request));
    response.status(201).location(`${request.baseUrl}/${row.id}`).json(row);
  };
  const update: RequestHandler = async (request, response) => {
    response.json(
      await service.update(
        parse(destinationId, request.params.id),
        parse(updateBody, request.body),
        actor(request),
      ),
    );
  };
  const changeStatus: RequestHandler = async (request, response) => {
    response.json(
      await service.changeStatus(
        parse(destinationId, request.params.id),
        parse(statusBody, request.body).status,
        actor(request),
      ),
    );
  };
  const gallery: RequestHandler = async (request, response) => {
    response.json(await service.gallery(parse(destinationId, request.params.id)));
  };
  return { list, get, create, update, changeStatus, gallery };
}
