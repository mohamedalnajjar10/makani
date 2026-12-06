export default {
  makani: {
    input: '../../docs/api/openapi.json',
    output: {
      target:'src/generated.ts',client:'react-query',httpClient:'fetch',
      override: {mutator: {path: './src/request.ts', name: 'request'}}
    }
  }
};
