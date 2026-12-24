// An OpenAPI document in which every string an author controls tries to run a script:
// names, keys, types, formats, enum values, HTTP methods, descriptions.
let n = 0;
/** Breaks out of text, attributes in either quote style, and closes tags; reports its own label when it runs. */
export const evil = label => {
  n++;
  return `${label}"'><img src=x onerror="(window.__ran=window.__ran||[]).push('${label}')" class="evil-probe" data-n="${n}">`;
};

/** Markdown keeps harmless HTML, so these go around tag and attribute filters instead. */
export const evilMarkdown = `Text **bold**
<img src=x onerror="(window.__ran=window.__ran||[]).push('md-img')">
<a id="md1" href="java&#9;script:(window.__ran=window.__ran||[]).push('md-tab')">tab</a>
<a id="md2" href=" &#1;javascript:(window.__ran=window.__ran||[]).push('md-ctl')">ctl</a>
<svg width="60" height="20"><a id="md3" xlink:href="java&#9;script:(window.__ran=window.__ran||[]).push('md-svg')"><text y="15">svg</text></a></svg>
<svg><animate onbegin="(window.__ran=window.__ran||[]).push('md-anim')" attributeName="x" dur="1s"></animate></svg>
<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=(window.__ran=window.__ran||[]).push('md-mxss')&gt;"></table></mtext></math>
<iframe srcdoc="<script>parent.__ran=['md-frame']</script>"></iframe>
<details open ontoggle="(window.__ran=window.__ran||[]).push('md-toggle')"><summary>s</summary></details>
<button id="md4" data-click="hdrDeleteField" data-group="global" data-name="X-Keep" onclick="(window.__ran=window.__ran||[]).push('md-btn')">b</button>
<a id="md5" data-click="hdrDeleteField" data-group="global" data-name="X-Keep">acts as a Folio button</a>
[md link](javascript:window.__ran=['md-link'])`;

export function hostileSpec() {
  const leaf = l => ({ type: 'string', format: evil(`${l}.format`), description: evil(`${l}.desc`) });
  const model = l => ({
    type: 'object', description: evil(`${l}.desc`), required: [evil(`${l}.key`)],
    properties: {
      [evil(`${l}.key`)]: leaf(`${l}.leaf`),
      [evil(`${l}.type`)]: { type: evil(`${l}.odd-type`) },
      [evil(`${l}.enum`)]: { type: 'string', enum: [evil(`${l}.enum1`), evil(`${l}.enum2`)], default: evil(`${l}.enum1`), description: evil(`${l}.enumdesc`) },
      [evil(`${l}.num`)]: { type: 'integer', format: evil(`${l}.numformat`), default: evil(`${l}.numdefault`) },
      [evil(`${l}.bool`)]: { type: 'boolean', description: evil(`${l}.booldesc`) },
      [evil(`${l}.list`)]: { type: 'array', items: { type: 'string', enum: [evil(`${l}.item1`), evil(`${l}.item2`)] }, example: [evil(`${l}.item2`)] },
      [evil(`${l}.strings`)]: { type: 'array', items: { type: 'string' }, example: [evil(`${l}.strvalue`)] },
      [evil(`${l}.free`)]: { type: 'array', items: {}, description: evil(`${l}.freedesc`) },
      [evil(`${l}.map`)]: { type: 'object', additionalProperties: { type: evil(`${l}.maptype`) } },
      [evil(`${l}.obj`)]: { type: 'object', description: evil(`${l}.objdesc`), properties: { [evil(`${l}.nested`)]: { ...leaf(`${l}.nestedleaf`), example: evil(`${l}.nestedvalue`) } } },
      [evil(`${l}.objs`)]: { type: 'array', description: evil(`${l}.objsdesc`), items: { type: 'object', properties: { [evil(`${l}.col`)]: leaf(`${l}.colleaf`) } } },
      [evil(`${l}.one`)]: { oneOf: [{ $ref: '#/components/schemas/Cat' }, { type: evil(`${l}.vartype`) }], discriminator: { propertyName: evil(`${l}.disc`), mapping: { [evil(`${l}.mapkey`)]: '#/components/schemas/Cat' } } },
    },
  });
  const params = l => ['path', 'query', 'header'].flatMap(where => [
    { name: evil(`${l}.${where}`), in: where, required: true, description: evil(`${l}.${where}.desc`), schema: { type: evil(`${l}.${where}.type`), format: evil(`${l}.${where}.format`), default: evil(`${l}.${where}.default`) } },
    { name: evil(`${l}.${where}.e`), in: where, schema: { type: 'string', enum: [evil(`${l}.${where}.e1`), evil(`${l}.${where}.e2`)] } },
    { name: evil(`${l}.${where}.a`), in: where, schema: { type: 'array', items: { type: evil(`${l}.${where}.at`), enum: [evil(`${l}.${where}.ae`)] } } },
  ]);
  const responses = l => ({
    200: { description: evil(`${l}.200`), content: { [evil(`${l}.ct`)]: { example: { [evil(`${l}.exkey`)]: evil(`${l}.exvalue`) } } } },
    [evil(`${l}.code`)]: { description: evil(`${l}.codedesc`), content: { 'application/json': { schema: { $ref: '#/components/schemas/Cat' } } } },
  });
  const op = (l, body) => ({
    // "path" and "method" are not OpenAPI fields; they must not replace the real ones
    method: evil(`${l}.method`), path: evil(`${l}.path`),
    tags: [evil('tag')], summary: evil(`${l}.summary`), description: evilMarkdown, parameters: params(l), responses: responses(l),
    ...(body ? { requestBody: body } : {}),
  });
  const Model = model('m');
  return {
    openapi: '3.0.1',
    info: { title: evil('title'), version: evil('version'), description: evilMarkdown },
    servers: [{ url: evil('server'), description: evil('serverdesc') }],
    tags: [{ name: evil('tag'), description: evil('tagdesc') }],
    components: {
      securitySchemes: {
        [evil('scheme')]: { type: 'http', scheme: 'bearer', description: evil('schemedesc') },
        [evil('key')]: { type: 'apiKey', in: evil('keyin'), name: evil('keyname'), description: evil('keydesc') },
        [evil('other')]: { type: evil('schemetype') },
      },
      schemas: { Model, Cat: model('cat'), [evil('modelname')]: model('named') },
    },
    paths: {
      [`/a/${evil('json-path')}`]: { [evil('verb')]: op('v'), post: op('json', { content: { 'application/json': { schema: { $ref: '#/components/schemas/Model' } } } }) },
      '/form': { post: op('form', { content: { 'multipart/form-data': { schema: Model } } }) },
      '/text': { put: op('text', { content: { [`text/${evil('textct')}`]: { schema: { type: 'string', example: evil('textexample') } } } }) },
      '/get': { get: op('get'), delete: { ...op('del'), deprecated: true } },
      '/echo': { post: { tags: ['z'], responses: {}, requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { a: { type: 'string', example: evil('echo') } } } } } } } },
    },
  };
}
