import {createServer} from 'node:http'
import {handle} from './handler.mjs'
createServer(handle).listen(4173, '127.0.0.1', () => console.log('http://127.0.0.1:4173'))
