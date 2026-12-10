import type { Request, RequestHandler } from 'express';
import { authenticationRequired } from '../../errors/http-error.js';
import { parse } from '../../errors/validation.js';
import type { createPackageService } from './package.service.js';
import {
  createPackageBody,
  packageId,
  packageListQuery,
  packageStatusBody,
  updatePackageBody,
} from './package.validation.js';

function actor(request: Request) {
  if (!request.admin) throw authenticationRequired();
  return request.admin.id;
}

export function createPackageController(service: ReturnType<typeof createPackageService>) {
  const list: RequestHandler = async (req, res) => {
    res.json(await service.list(parse(packageListQuery, req.query)));
  };
  const get: RequestHandler = async (req, res) => {
    res.json(await service.get(parse(packageId, req.params.id)));
  };
  const create: RequestHandler = async (req, res) => {
    const row = await service.create(parse(createPackageBody, req.body), actor(req));
    res.status(201).location(`${req.baseUrl}/${row.id}`).json(row);
  };
  const update: RequestHandler = async (req, res) => {
    res.json(
      await service.update(
        parse(packageId, req.params.id),
        parse(updatePackageBody, req.body),
        actor(req),
      ),
    );
  };
  const status: RequestHandler = async (req, res) => {
    res.json(
      await service.status(
        parse(packageId, req.params.id),
        parse(packageStatusBody, req.body).status,
        actor(req),
      ),
    );
  };
  return { list, get, create, update, status };
}
