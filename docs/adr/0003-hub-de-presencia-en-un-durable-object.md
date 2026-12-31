# Agregar las posiciones en un Durable Object de Cloudflare

Si cada posición se reenvía a todas las personas conectadas, el tráfico crece con el cuadrado del número de personas. La función Personas usa un hub que reúne las posiciones y envía a cada conexión una instantánea periódica, de modo que el tráfico crece de forma lineal. El hub es un único Durable Object de Cloudflare, precedido por un Worker que valida cada conexión.

## Opciones consideradas

- **Supabase Realtime**: ofrece autenticación, base de datos y tiempo real administrados. Se descartó porque reenvía mensaje por mensaje. Con un envío cada 10 segundos por persona, unas 30 personas simultáneas alcanzan los [100 mensajes por segundo del plan gratuito](https://supabase.com/docs/guides/realtime/limits).
- **Servidor WebSocket propio en una máquina virtual**: ofrece control total. Se descartó porque requiere operar y mantener infraestructura.

## Consecuencias

- El hub usa la WebSocket Hibernation API. Un Durable Object que puede hibernar [no genera cargos por duración](https://developers.cloudflare.com/durable-objects/platform/pricing/) mientras está inactivo.
- El código del hub es propio y depende de Cloudflare.
- La capacidad de un solo Durable Object no se ha medido con carga.
- El desarrollo local usa otro hub, [`server/hub.ts`](../../server/hub.ts). Ambos comparten las reglas de [`src/services/`](../../src/services/). Un cambio en el manejo de conexiones debe aplicarse en ambos.
