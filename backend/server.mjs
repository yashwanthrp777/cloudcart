// Local development starter only. Before public deployment replace dev token
// with Cognito/JWT and per-user resource ownership checks.
import express from 'express';
import cors from 'cors';
import mysql from 'mysql2/promise';
import {createServer} from 'node:http';
import {Server} from 'socket.io';
const {DB_HOST='db',DB_USER='cloudcart',DB_PASSWORD,DB_NAME='cloudcart',DEV_TOKEN,WEB_ORIGIN='http://localhost:5173',PORT=3000}=process.env;
if(!DB_PASSWORD||!DEV_TOKEN)throw new Error('Set DB_PASSWORD and DEV_TOKEN in environment');
const db=mysql.createPool({host:DB_HOST,user:DB_USER,password:DB_PASSWORD,database:DB_NAME,connectionLimit:10});
const app=express();app.use(cors({origin:WEB_ORIGIN}));app.use(express.json({limit:'32kb'}));
const server=createServer(app);const io=new Server(server,{cors:{origin:WEB_ORIGIN}});
app.get('/health',async(req,res)=>{try{await db.query('SELECT 1');res.json({ok:true})}catch{res.status(503).json({ok:false})}});
app.use('/api',(req,res,next)=>req.get('Authorization')==='Bearer '+DEV_TOKEN?next():res.sendStatus(401));
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
app.get('/api/products',route(async(req,res)=>{const [rows]=await db.execute('SELECT id,name,brand,category,price,stock FROM products WHERE name LIKE ?', ['%'+String(req.query.q||'')+'%']);res.json(rows)}));
app.get('/api/orders',route(async(req,res)=>{const [rows]=await db.query('SELECT * FROM orders ORDER BY created_at DESC');res.json(rows)}));
app.post('/api/orders',route(async(req,res)=>{
 const {items,customer,address}=req.body;
 if(!Array.isArray(items)||items.length<1||items.length>100||typeof customer!=='string'||!customer.trim()||typeof address!=='string'||!address.trim()||customer.length>120||address.length>500)return res.status(400).json({error:'Invalid order'});
 const aggregated=new Map();for(const i of items){if(!Number.isSafeInteger(i.id)||!Number.isSafeInteger(i.qty)||i.qty<1||i.qty>100)return res.status(400).json({error:'Invalid item'});aggregated.set(i.id,(aggregated.get(i.id)||0)+i.qty)}
 const conn=await db.getConnection();try{await conn.beginTransaction();let total=0;const validated=[];
 for(const [id,qty] of [...aggregated].sort((a,b)=>a[0]-b[0])){
 const [[p]]=await conn.execute('SELECT id,price,stock FROM products WHERE id=? FOR UPDATE',[id]);if(!p||p.stock<qty){await conn.rollback();return res.status(409).json({error:'Insufficient stock'})}
 total+=Number(p.price)*qty;validated.push({id,qty,price:p.price});}
 const [o]=await conn.execute('INSERT INTO orders(customer,address,total,status) VALUES(?,?,?,?)',[customer,address,total,0]);
 for(const i of validated){await conn.execute('INSERT INTO order_items(order_id,product_id,qty,price) VALUES(?,?,?,?)',[o.insertId,i.id,i.qty,i.price]);await conn.execute('UPDATE products SET stock=stock-? WHERE id=?',[i.qty,i.id])}
 await conn.commit();res.status(201).json({id:o.insertId,total,status:0,payment:'simulation'});
 }catch(err){await conn.rollback();throw err}finally{conn.release()}
}));
app.patch('/api/orders/:id/status',route(async(req,res)=>{const n=Number(req.body.status),id=Number(req.params.id);if(!Number.isSafeInteger(id)||!Number.isInteger(n)||n<1||n>4)return res.sendStatus(400);
 const [r]=await db.execute('UPDATE orders SET status=? WHERE id=? AND status=?',[n,id,n-1]);if(!r.affectedRows)return res.sendStatus(409);io.to('order:'+id).emit('order:status',{id,status:n});res.json({id,status:n})}));
app.get('/api/campaigns',route(async(req,res)=>{const [rows]=await db.query('SELECT * FROM campaigns');res.json(rows)}));
app.post('/api/campaigns',route(async(req,res)=>{const {name,product,budget}=req.body;if(typeof name!=='string'||!name.trim()||name.length>120||!Number.isInteger(product)||!Number.isFinite(budget)||budget<=0)return res.sendStatus(400);const [r]=await db.execute('INSERT INTO campaigns(name,product_id,budget) VALUES(?,?,?)',[name,product,budget]);res.status(201).json({id:r.insertId})}));
io.use((socket,next)=>socket.handshake.auth.token===DEV_TOKEN?next():next(new Error('Unauthorized')));
io.on('connection',socket=>{socket.on('order:join',async(id)=>{if(!Number.isSafeInteger(id))return;const [r]=await db.execute('SELECT id FROM orders WHERE id=?',[id]);if(r.length)socket.join('order:'+id)});socket.on('delivery:location',async({id,lat,lng}={})=>{if(!Number.isSafeInteger(id)||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)return;const [r]=await db.execute('SELECT id FROM orders WHERE id=? AND status=3',[id]);if(r.length)io.to('order:'+id).emit('delivery:location',{id,lat,lng,at:Date.now()})})});
app.use((err,req,res,next)=>{console.error(err.message);res.status(500).json({error:'Internal server error'})});
server.listen(PORT,()=>console.log('CloudCart development API listening on '+PORT));
