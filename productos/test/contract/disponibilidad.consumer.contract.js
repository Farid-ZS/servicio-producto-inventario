// Contrato del CONSUMIDOR: Productos espera esto de Inventario (ADR-019).
// Ejecutar: npm run test:contract   (genera ../pacts/productos-inventario.json)
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PactV3, MatchersV3 } from '@pact-foundation/pact';
import { InventarioClient } from '../../src/infrastructure/http/inventario-client.js';

const { eachLike, integer, string, like, uuid, regex } = MatchersV3;
const PRODUCTO = 'a0000000-0000-4000-8000-000000000001';
const JSON_CT = { 'Content-Type': regex('application/json.*', 'application/json; charset=utf-8') };
const TOKEN_VALIDO = 'token-valido-de-prueba';
const TOKEN_INVALIDO = 'token-invalido';

const pact = new PactV3({
  consumer: 'productos',
  provider: 'inventario',
  dir: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../pacts'),
  logLevel: 'warn',
});
const cliente = (baseUrl, token) => new InventarioClient({ baseUrl, firmante: { firmar: () => token }, timeoutMs: 2000 });
const errorComun = (code) => ({ code, message: string('mensaje'), details: like({}), correlationId: string('c-1') });

test('disponibilidad por lote: producto con stock', async () => {
  pact.addInteraction({
    states: [{ description: 'existe stock del producto' }],
    uponReceiving: 'una consulta de disponibilidad de un producto con stock',
    withRequest: { method: 'GET', path: '/inventory/availability', query: { productIds: PRODUCTO }, headers: { Authorization: `Bearer ${TOKEN_VALIDO}` } },
    willRespondWith: {
      status: 200, headers: JSON_CT,
      body: { source: string('db'), items: eachLike({ productId: uuid(PRODUCTO), physicalStock: integer(50), reservedStock: integer(0), availableStock: integer(50) }) },
    },
  });
  await pact.executeTest(async (mock) => {
    const mapa = await cliente(mock.url, TOKEN_VALIDO).consultarPorLote([PRODUCTO]);
    assert.equal(mapa.get(PRODUCTO), 50);
  });
});

test('disponibilidad por lote: producto sin stock registrado devuelve 0', async () => {
  pact.addInteraction({
    states: [{ description: 'no existe stock del producto' }],
    uponReceiving: 'una consulta de disponibilidad de un producto sin stock registrado',
    withRequest: { method: 'GET', path: '/inventory/availability', query: { productIds: PRODUCTO }, headers: { Authorization: `Bearer ${TOKEN_VALIDO}` } },
    willRespondWith: {
      status: 200, headers: JSON_CT,
      body: { source: string('db'), items: eachLike({ productId: uuid(PRODUCTO), physicalStock: integer(0), reservedStock: integer(0), availableStock: integer(0) }) },
    },
  });
  await pact.executeTest(async (mock) => {
    const mapa = await cliente(mock.url, TOKEN_VALIDO).consultarPorLote([PRODUCTO]);
    assert.equal(mapa.get(PRODUCTO), 0);
  });
});

test('token inválido: 401 con el formato común de error y Productos no muestra disponibilidad', async () => {
  pact.addInteraction({
    uponReceiving: 'una consulta de disponibilidad con token inválido',
    withRequest: { method: 'GET', path: '/inventory/availability', query: { productIds: PRODUCTO }, headers: { Authorization: `Bearer ${TOKEN_INVALIDO}` } },
    willRespondWith: { status: 401, headers: JSON_CT, body: errorComun('UNAUTHORIZED') },
  });
  await pact.executeTest(async (mock) => {
    await assert.rejects(cliente(mock.url, TOKEN_INVALIDO).consultarPorLote([PRODUCTO]),
      (e) => e.code === 'SERVICE_UNAVAILABLE' && e.details.upstreamStatus === 401);
  });
});

test('identificadores inválidos: 400 con el formato común de error', async () => {
  pact.addInteraction({
    uponReceiving: 'una consulta de disponibilidad con un identificador que no es UUID',
    withRequest: { method: 'GET', path: '/inventory/availability', query: { productIds: 'no-es-uuid' }, headers: { Authorization: `Bearer ${TOKEN_VALIDO}` } },
    willRespondWith: { status: 400, headers: JSON_CT, body: errorComun('INVALID_REQUEST') },
  });
  await pact.executeTest(async (mock) => {
    await assert.rejects(cliente(mock.url, TOKEN_VALIDO).consultarPorLote(['no-es-uuid']),
      (e) => e.code === 'SERVICE_UNAVAILABLE' && e.details.upstreamStatus === 400);
  });
});
