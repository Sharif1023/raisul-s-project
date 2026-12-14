import nodemailer from 'nodemailer';
import type { ResendMessage } from './resend';

export type GmailAccount = {address:string;appPassword:string};

export function gmailTransport(mailbox: GmailAccount) {
  return nodemailer.createTransport({
    host:'smtp.gmail.com',port:465,secure:true,
    auth:{user:mailbox.address,pass:mailbox.appPassword},
    connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000,
    disableFileAccess:true,disableUrlAccess:true,
  });
}

export async function sendGmailMessage(mailbox:GmailAccount,message:ResendMessage,id:string) {
  const transport=gmailTransport(mailbox);
  try {
    await transport.sendMail({
      from:{name:"Raisul's Marketing Lab",address:mailbox.address},
      to:message.to,replyTo:message.reply_to,subject:message.subject,text:message.text,html:message.html,
      messageId:`<${id}@${mailbox.address.split('@').at(-1)}>`,
    });
  } finally {
    transport.close();
  }
}

export function retryableSmtpError(error:unknown) {
  // An explicit temporary rejection is safe to retry. A connection lost after
  // sending the message body may already have been accepted by the mail server.
  if(!error||typeof error!=='object')return false;
  const {responseCode}=error as {responseCode?:number};
  return typeof responseCode==='number'&&responseCode>=400&&responseCode<500;
}
