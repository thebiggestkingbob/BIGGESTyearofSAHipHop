'use strict';
// Server only. Supply verified database events, never request bodies.
const site='https://tappedinfm.co.za/';
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function render(kind,event={}){
 const {amount,ref,item}=event;
 const receipt=kind==='receipt';
 if(receipt&&(!Number.isSafeInteger(amount)||amount<=0||!ref||!event.paidAt||event.status!=='paid'))throw Error('Unconfirmed payment');
 if(kind==='print'&&(!/^(Poster|Canvas) (30|50)$/.test(item)||!ref))throw Error('Invalid print');
 if(kind==='submission'&&!item)throw Error('Missing project');
 const templates={
  confirmation:['Confirm your email','One last step','Confirm your email to activate your listener profile. Open this link in the browser where you signed up.','Confirm email','{{ .ConfirmationURL }}'],
  recovery:['Reset your password','Choose a new password','Open this link in the browser where you requested the reset. If you didn’t request it, you can ignore this email.','Reset password','{{ .ConfirmationURL }}'],
  password_changed:['Your password changed','Password updated','Your TAPPED IN FM password has changed. If this wasn’t you, open FM and use Forgot password immediately.','Open FM',site],
  welcome:['Welcome to TAPPED IN FM','You’re tapped in.','See what other listeners have on repeat. Play a chart, follow someone whose taste you trust and start building your own sound.','Explore FM',site],
  submission:['Project received','We’ve got your project.',String(item)+' is in your submissions. Check its status for payment or review updates.','View submissions',site+'?submissions=1'],
  receipt:['Payment receipt','Payment received','We received R'+amount+'.00 for '+item+'. Reference '+ref+'. Paid '+event.paidAt+'.','Open FM',site],
  print:['Print request received','We’ve got your request.',item+' cm. Reference '+ref+'. This confirms your request. Payment and delivery are separate steps.','Open FM',site]
 };
 if(!Object.hasOwn(templates,kind))throw Error('Unknown template');
 const [subject,title,body,action,url]=templates[kind];
 const html='<div style="background:#eee;padding:24px 10px"><div style="max-width:520px;margin:auto;background:#fff;color:#111;font:16px/1.55 Arial,sans-serif;padding:32px;border-top:5px solid #d90000"><strong style="color:#d90000;letter-spacing:1px">+TAPPED IN FM</strong><h1 style="font-size:32px;line-height:1.08">'+title+'</h1><p>'+escapeHTML(body)+'</p><a style="display:inline-block;background:#111;color:white;text-decoration:none;padding:13px 20px;font-weight:bold" href="'+url+'">'+action+'</a><p style="font-size:12px;margin-top:32px;color:#555">TAPPED IN FM &nbsp; / &nbsp; THE BIGGEST</p></div></div>';
 return {subject:subject+' · TAPPED IN FM',html,text:[title,body,action+' '+url].join('\n\n')};
}
async function deliver(event,apiKey,from,send=fetch){
 if(!['welcome','submission','print','receipt'].includes(event.kind)||!apiKey||!from||!event.email||!event.id)throw Error('Incomplete mail event');
 const message=render(event.kind,event);
 const response=await send('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':'fm/'+event.kind+'/'+event.id},body:JSON.stringify({from,to:[event.email],...message}),signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('Mail provider status '+response.status);
 const {id}=await response.json();
 if(!id)throw Error('Missing mail acknowledgement');
 return id;
}
module.exports={render,deliver};
