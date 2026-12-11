export interface SriSoapResultado {
  exito: boolean;
  estadoSri: "autorizada" | "en_proceso" | "rechazada";
  numeroAutorizacion?: string;
  fechaAutorizacion?: string;
  xmlAutorizado?: string;
  mensajes: string[];
}

const ENDPOINTS = {
  testing: {
    recepcion:
      "https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline",
    autorizacion:
      "https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline",
  },
  production: {
    recepcion:
      "https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline",
    autorizacion:
      "https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline",
  },
} as const;

function extraerTag(xml: string, tag: string): string | null {
  const match = xml.match(
    new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"),
  );
  return match ? match[1].trim() : null;
}

function extraerMensajesSRI(xml: string): string[] {
  const mensajes: string[] = [];
  const bloques = xml.match(/<mensaje>[\s\S]*?<\/mensaje>/gi) || [];

  for (const bloque of bloques) {
    const id = extraerTag(bloque, "identificador") || "";
    const msg = extraerTag(bloque, "mensaje") || "";
    const info = extraerTag(bloque, "informacionAdicional") || "";
    const texto = [id ? `[${id}]` : "", msg, info ? `(${info})` : ""]
      .filter(Boolean)
      .join(" ");
    if (texto) mensajes.push(texto);
  }
  return mensajes;
}

function esperar(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function enviarYAutorizarSRI(params: {
  xmlFirmado: string;
  claveAcceso: string;
  ambiente: "testing" | "production";
}): Promise<SriSoapResultado> {
  const urls = ENDPOINTS[params.ambiente];
  const xmlBase64 = Buffer.from(params.xmlFirmado, "utf8").toString("base64");

  // 1. Recepción del comprobante
  const soapRecepcion = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.recepcion">
  <soapenv:Header/>
  <soapenv:Body>
    <ec:validarComprobante>
      <xml>${xmlBase64}</xml>
    </ec:validarComprobante>
  </soapenv:Body>
</soapenv:Envelope>`;

  const resRec = await fetch(urls.recepcion, {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=utf-8" },
    body: soapRecepcion,
  });

  const textRec = await resRec.text();
  const estadoRec = (extraerTag(textRec, "estado") || "").toUpperCase();
  const mensajesRec = extraerMensajesSRI(textRec);

  if (estadoRec !== "RECIBIDA") {
    return {
      exito: false,
      estadoSri: "rechazada",
      mensajes:
        mensajesRec.length > 0
          ? mensajesRec
          : [`El SRI devolvió estado: ${estadoRec || "SIN_RESPUESTA"}`],
    };
  }

  // 2. Consulta de Autorización (hasta 2 intentos con pausa breve)
  const soapAutorizacion = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="http://ec.gob.sri.ws.autorizacion">
  <soapenv:Header/>
  <soapenv:Body>
    <ec:autorizacionComprobante>
      <claveAccesoComprobante>${params.claveAcceso}</claveAccesoComprobante>
    </ec:autorizacionComprobante>
  </soapenv:Body>
</soapenv:Envelope>`;

  for (let intento = 0; intento < 2; intento++) {
    await esperar(intento === 0 ? 1500 : 2500);

    const resAut = await fetch(urls.autorizacion, {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8" },
      body: soapAutorizacion,
    });

    const textAut = await resAut.text();
    const estadoAut = (extraerTag(textAut, "estado") || "").toUpperCase();
    const mensajesAut = extraerMensajesSRI(textAut);

    if (estadoAut === "AUTORIZADO") {
      return {
        exito: true,
        estadoSri: "autorizada",
        numeroAutorizacion:
          extraerTag(textAut, "numeroAutorizacion") || params.claveAcceso,
        fechaAutorizacion:
          extraerTag(textAut, "fechaAutorizacion") || undefined,
        xmlAutorizado: textAut,
        mensajes: mensajesAut,
      };
    }

    if (estadoAut === "NO AUTORIZADO" || estadoAut === "RECHAZADA") {
      return {
        exito: false,
        estadoSri: "rechazada",
        mensajes:
          mensajesAut.length > 0
            ? mensajesAut
            : ["El SRI marcó el comprobante como NO AUTORIZADO."],
      };
    }
  }

  return {
    exito: true,
    estadoSri: "en_proceso",
    mensajes: [
      "Comprobante RECIBIDO por el SRI y pendiente de autorización final.",
    ],
  };
}
