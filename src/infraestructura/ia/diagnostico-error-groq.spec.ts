import { clasificarErrorGroq } from './diagnostico-error-groq';

describe('diagnóstico Groq: solo literales acotados', () => {
  test('clasifica exclusivamente tipo documentado y nombres exactos de parámetros', () => {
    expect(clasificarErrorGroq(JSON.stringify({ error: { type: 'invalid_request_error', param: 'tools', message: 'secreto_ficticio' } })))
      .toEqual(['GROQ_ERROR_INVALID_REQUEST', 'GROQ_PARAM_TOOLS']);
    for (const [p, esperado] of Object.entries({ model:'GROQ_PARAM_MODEL', messages:'GROQ_PARAM_MESSAGES', tools:'GROQ_PARAM_TOOLS',
      tool_choice:'GROQ_PARAM_TOOL_CHOICE', response_format:'GROQ_PARAM_RESPONSE_FORMAT', max_completion_tokens:'GROQ_PARAM_MAX_COMPLETION_TOKENS',
      reasoning_effort:'GROQ_PARAM_REASONING_EFFORT', include_reasoning:'GROQ_PARAM_INCLUDE_REASONING', parallel_tool_calls:'GROQ_PARAM_PARALLEL_TOOL_CALLS' })) {
      expect(clasificarErrorGroq(JSON.stringify({ error: { type:'invalid_request_error', param:p } }))).toEqual(['GROQ_ERROR_INVALID_REQUEST', esperado]);
    }
  });
  test.each(['tools.secreto', '__proto__', 'constructor', 'secreto_ficticio', ['tools'], { tools:true }])('nunca retransmite parámetro arbitrario %p', param => {
    const r = clasificarErrorGroq(JSON.stringify({ error: { type:'secreto_ficticio', param, message:'secreto_ficticio' } }));
    expect(r).toEqual(['GROQ_ERROR_TIPO_OTRO','GROQ_PARAM_OTRO']); expect(JSON.stringify(r)).not.toContain('secreto_ficticio');
  });
  test('solo informa presencia de failed_generation sin copiar contenido o identificadores', () => {
    expect(clasificarErrorGroq(JSON.stringify({error:{type:'invalid_request_error',failed_generation:{tool_call_id:'secreto_ficticio',attempted_arguments:'secreto_ficticio'}}})))
      .toEqual(['GROQ_ERROR_INVALID_REQUEST','GROQ_FAILED_GENERATION_PRESENTE']);
  });
  test.each(['{', '{}', 'null', '{"error":{"type":"invalid_request_error","type":"otro"}}',
    '{"error":{"__proto__":{"polluted":true}}}', 'x'.repeat(8193)])('rechaza JSON inválido, duplicado, tóxico o grande', body => {
    expect(clasificarErrorGroq(body)).toEqual(['GROQ_ERROR_JSON_INVALIDO']);
  });
});
