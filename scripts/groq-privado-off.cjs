'use strict';
// Único hijo permitido por custodia. No carga Nest, .env, sockets ni una ruta del operador.
// La copia one-shot de la clave no se imprime, ni se guarda, ni se usa para inferencia.
const ready = typeof process.env.AI_API_KEY === 'string' && process.env.AI_API_KEY.length > 0;
delete process.env.AI_API_KEY;
if (!ready || process.argv.length !== 2) process.exitCode = 1;
else process.stdout.write('GROQ_PRIVATE_OFF\n');
