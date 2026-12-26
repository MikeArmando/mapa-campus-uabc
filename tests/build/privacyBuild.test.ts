import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { build } from 'vite';

const FICTIONAL_DATA = {
  VITE_PRIVACY_NAME: 'Persona Ficticia',
  VITE_PRIVACY_ADDRESS: 'Calle Inventada #123, Colonia Ejemplo',
  VITE_PRIVACY_EMAIL: 'contacto@example.com',
};

async function buildSite(mode: string): Promise<string> {
  const result = await build({
    mode,
    logLevel: 'silent',
    build: { write: false },
  });
  assert.ok('output' in result);
  const page = result.output.find((f) => f.fileName === 'privacidad.html');
  assert.ok(page?.type === 'asset');
  return String(page.source);
}

function clearData(): void {
  for (const name of Object.keys(FICTIONAL_DATA)) delete process.env[name];
}

afterEach(clearData);

test('a build to publish fails while the notice is incomplete', async () => {
  Object.assign(process.env, FICTIONAL_DATA, { VITE_PRIVACY_ADDRESS: ' ' });
  await assert.rejects(buildSite('production'), /\[pendiente: domicilio\]/);
});

test('a build to publish does not report the data that is present', async () => {
  Object.assign(process.env, FICTIONAL_DATA);
  const message = await buildSite('production').then(
    () => '',
    (err: Error) => err.message
  );
  assert.doesNotMatch(message, /nombre|domicilio|correo/);
});

test('the notice shows the data', async () => {
  Object.assign(process.env, FICTIONAL_DATA);
  const page = await buildSite('test');
  for (const value of Object.values(FICTIONAL_DATA)) {
    assert.ok(page.includes(value), value);
  }
});

test('a test build works without the data', async () => {
  clearData();
  assert.match(await buildSite('test'), /\[pendiente: nombre completo\]/);
});
