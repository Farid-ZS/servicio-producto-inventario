// Verificación del PROVEEDOR: Inventario cumple lo que Productos espera (ADR-019).
// Requiere haber generado antes ../pacts/productos-inventario.json (consumidor).
// Ejecutar: npm run test:contract
import test from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import { Verifier } from '@pact-foundation/pact';
import { crearApp } from '../../src/adapters/in/http/app.js';
import { ConsultarDisponibilidad } from '../../src/application/casos-de-uso/consultar-disponibilidad.js';

const PRODUCTO = 'a0000000-0000-4000-8000-000000000001';
const SECRETOS = { user: 'secreto-usuarios-test', service: 'secreto-servicios-test' };
const TOKEN_VALIDO = 'token-valido-de-prueba';
const aqui = path.dirname(fileURLToPath(import.meta.url));

// Repositorio en memoria: los "provider states" fijan sus datos.
const stock = new Map();
const disponibilidad = {
  consultarPorLote: async (ids) => ({ source: 'db', items: ids.filter((i) => stock.has(i)).map((i) => ({ productId: i, ...stock.get(i) })) }),
};
const log = { info() {}, warn() {}, error() {} };
const app = crearApp({ casosDeUso: { disponibilidad: new ConsultarDisponibilidad({ disponibilidad }) }, secretos: SECRETOS, log });

test('Inventario cumple el contrato de disponibilidad con Productos', async () => {
  const server = app.listen(0);
  try {
    await new Verifier({
      provider: 'inventario',
      providerBaseUrl: `http://127.0.0.1:${server.address().port}`,
      pactUrls: [path.resolve(aqui, '../../../pacts/productos-inventario.json')],
      stateHandlers: {
        'existe stock del producto': async () => { stock.set(PRODUCTO, { physicalStock: 50, reservedStock: 0, availableStock: 50 }); },
        'no existe stock del producto': async () => { stock.clear(); },
      },
      // El token del contrato se reemplaza por un JWT de servicio realmente firmado; 'token-invalido' pasa intacto y debe dar 401.
      requestFilter: (req, _res, next) => {
        if (req.headers.authorization === `Bearer ${TOKEN_VALIDO}`) {
          const t = jwt.sign({ sub: 'productos-service', roles: ['SERVICE_PRODUCTOS'], typ: 'service' }, SECRETOS.service, { algorithm: 'HS256', expiresIn: '1h' });
          req.headers.authorization = `Bearer ${t}`;
        }
        next();
      },
    }).verifyProvider();
  } finally { server.close(); }
});
