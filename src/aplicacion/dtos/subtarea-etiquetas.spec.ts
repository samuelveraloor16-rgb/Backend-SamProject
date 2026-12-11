import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CrearSubtareaDto } from './tarea-dtos';

describe('CrearSubtareaDto: etiquetas', () => {
  it('acepta etiquetas opcionales', async () => {
    const dto = plainToInstance(CrearSubtareaDto, { titulo: 'Sub', etiquetas: ['id'] });
    expect(await validate(dto)).toHaveLength(0);
  });

  it.each([{ etiquetas: 'id' }, { etiquetas: [1] }, { etiquetas: Array(21).fill('id') }])(
    'rechaza etiquetas inválidas: %j', async (input) => {
      const dto = plainToInstance(CrearSubtareaDto, { titulo: 'Sub', ...input });
      expect((await validate(dto)).some(error => error.property === 'etiquetas')).toBe(true);
    },
  );
});
