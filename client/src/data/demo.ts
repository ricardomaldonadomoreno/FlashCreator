export type DemoMessage = {
  id: string;
  direction: "in" | "out";
  text: string;
  time: string;
  status?: "pending" | "sent" | "delivered" | "read" | "played" | "failed" | "received";
};

export type DemoConversation = {
  id: string;
  name: string;
  initials: string;
  color: string;
  preview: string;
  time: string;
  unread: number;
  lastDirection: "in" | "out";
  messages: DemoMessage[];
};

export const demoConversations: DemoConversation[] = [
  {
    id: "sofia",
    name: "Sofía Ramírez",
    initials: "SR",
    color: "mint",
    preview: "¿Tienen envío a Heredia?",
    time: "11:42",
    unread: 2,
    lastDirection: "in",
    messages: [
      { id: "s1", direction: "in", text: "Hola, ¿hacen entregas fuera de San José?", time: "11:36" },
      { id: "s2", direction: "out", text: "¡Hola, Sofía! Sí, coordinamos entregas en varias zonas del país.", time: "11:38", status: "read" },
      { id: "s3", direction: "in", text: "¿Tienen envío a Heredia?", time: "11:42" },
    ],
  },
  {
    id: "diego",
    name: "Diego Mena",
    initials: "DM",
    color: "lavender",
    preview: "Perfecto, me sirve el jueves.",
    time: "10:18",
    unread: 0,
    lastDirection: "in",
    messages: [
      { id: "d1", direction: "out", text: "Podemos coordinar la entrega para el jueves por la mañana.", time: "10:02", status: "read" },
      { id: "d2", direction: "in", text: "Perfecto, me sirve el jueves.", time: "10:18" },
    ],
  },
  {
    id: "mariana",
    name: "Mariana López",
    initials: "ML",
    color: "peach",
    preview: "¿Me puedes enviar la factura?",
    time: "09:56",
    unread: 1,
    lastDirection: "in",
    messages: [
      { id: "m1", direction: "in", text: "Buenos días. Ya recibí el pedido, muchas gracias.", time: "09:51" },
      { id: "m2", direction: "in", text: "¿Me puedes enviar la factura?", time: "09:56" },
    ],
  },
  {
    id: "carlos",
    name: "Carlos Vega",
    initials: "CV",
    color: "blue",
    preview: "Ya quedó aplicado, gracias.",
    time: "Ayer",
    unread: 0,
    lastDirection: "out",
    messages: [
      { id: "c1", direction: "in", text: "Quería confirmar si todavía puedo cambiar la dirección.", time: "Ayer" },
      { id: "c2", direction: "out", text: "Sí, claro. Ya actualicé los datos para el envío.", time: "Ayer", status: "read" },
      { id: "c3", direction: "in", text: "Ya quedó aplicado, gracias.", time: "Ayer" },
    ],
  },
  {
    id: "ana",
    name: "Ana P.",
    initials: "AP",
    color: "yellow",
    preview: "¿Cuál es el horario de hoy?",
    time: "Lun",
    unread: 0,
    lastDirection: "in",
    messages: [
      { id: "a1", direction: "in", text: "¿Cuál es el horario de hoy?", time: "Lun" },
    ],
  },
];

export const exampleDraft =
  "¡Hola, Sofía! Sí, podemos coordinar el envío a Heredia. Si me compartes el distrito, te confirmo el costo exacto antes de completar el pedido.";
