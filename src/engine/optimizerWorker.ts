import { optimize } from './optimizer';
self.onmessage=({data})=>self.postMessage(optimize(data.input,data.limits));
