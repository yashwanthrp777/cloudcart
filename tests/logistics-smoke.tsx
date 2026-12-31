import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import assert from 'node:assert/strict';
import LogisticsApp,{emptyLogistics,getMeta,reserved,stage} from '../src/logistics';
import {App} from '../src/main';
import type {State,Order,Product} from '../src/main';
const product:Product={id:1,name:'Demo item',brand:'Demo',category:'Electronics',price:100,old:120,stock:8,rating:4,img:0};
const order:Order={id:'CC-TEST',items:[{id:1,name:'Demo item',qty:2,price:100}],total:200,status:0,customer:'Demo',address:'Demo address',payment:'Demo cash on delivery',date:'Today',progress:0};
const db:State={products:[product],cart:{},orders:[order],saved:[],campaigns:[],reviews:[],tickets:[],notices:[],compare:[],profile:{name:'',address:'',pin:''},logistics:emptyLogistics};
assert.equal(reserved(db,product),2);
assert.equal(getMeta(db,product).sku,'CC-SKU-1');
for(const [patch,label] of [[{},'Confirmed'],[{fulfillment:'Picking'},'Picking'],[{fulfillment:'Picked'},'Picked'],[{status:1},'Packed'],[{status:2},'Ready for pickup'],[{status:2,accepted:true},'Accepted by rider'],[{status:3},'Out for delivery'],[{status:3,progress:100},'At destination'],[{status:3,deliveryState:'Failed'},'Failed delivery'],[{status:3,deliveryState:'RTO'},'Return to hub'],[{status:4},'Delivered'],[{status:6},'Returned']] as const){assert.equal(stage({...order,...patch} as Order),label)}
assert.equal(reserved({...db,orders:[{...order,status:2}]},product),0);
const noop=()=>{};
const wh=renderToStaticMarkup(<LogisticsApp db={db} setDb={noop} mode="warehouse" go={noop}/>);
assert.match(wh,/Warehouse OS/);assert.match(wh,/Awaiting pick/);assert.match(wh,/CC-TEST/);
const rider=renderToStaticMarkup(<LogisticsApp db={{...db,orders:[{...order,status:2,driver:'Ravi (demo)'}]}} setDb={noop} mode="delivery" go={noop}/>);
assert.match(rider,/Rider Connect/);assert.match(rider,/Assigned jobs/);assert.match(rider,/CC-TEST/);
console.log('PASS: warehouse and rider server render, stage labels, reservation counts, SKU defaults');

const shop=renderToStaticMarkup(<App/>);
assert.match(shop,/Discover your favourites/);assert.match(shop,/Track order/);assert.doesNotMatch(shop,/Switch workspace|Connected operations applications|Warehouse OS|Rider Connect|Implementation roadmap|href="#\/warehouse/);
console.log('PASS: customer storefront renders without internal application navigation');
