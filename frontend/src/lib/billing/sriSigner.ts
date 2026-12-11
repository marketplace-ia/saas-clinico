import crypto from "crypto";
import forge from "node-forge";

function sha1Base64(data: string | Buffer): string {
  return crypto.createHash("sha1").update(data).digest("base64");
}

function hexToBase64(hex: string): string {
  const clean = hex.length % 2 === 1 ? `0${hex}` : hex;
  return Buffer.from(clean, "hex").toString("base64");
}

function formatearBase64Lineas(b64: string): string {
  return b64.match(/.{1,76}/g)?.join("\n") || b64;
}

function obtenerIssuerRFC2253(cert: forge.pki.Certificate): string {
  return [...cert.issuer.attributes]
    .reverse()
    .map((attr) => `${attr.shortName || attr.name}=${attr.value}`)
    .join(",");
}

function hexToDecimal(hexStr: string): string {
  return BigInt(`0x${hexStr}`).toString(10);
}

export function firmarXmlXadesBes(
  xmlSinFirma: string,
  p12Buffer: Buffer,
  password: string,
): string {
  const der = forge.util.createBuffer(p12Buffer.toString("binary"), "raw");
  const asn1 = forge.asn1.fromDer(der);
  const p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);

  const shroudedBags =
    p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
      forge.pki.oids.pkcs8ShroudedKeyBag
    ] || [];
  const plainBags =
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ||
    [];
  const privateKey = (shroudedBags[0]?.key || plainBags[0]?.key) as
    | forge.pki.rsa.PrivateKey
    | undefined;

  if (!privateKey) {
    throw new Error("No se encontró una clave privada RSA válida en el .p12.");
  }

  const certBags =
    p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ||
    [];
  const certs = certBags
    .map((b) => b.cert)
    .filter((c): c is forge.pki.Certificate => Boolean(c));

  const cert =
    certs.find((c) => {
      const bc = c.getExtension("basicConstraints") as { cA?: boolean } | null;
      return !bc?.cA;
    }) || certs[0];

  if (!cert) {
    throw new Error("No se encontró el certificado X.509 en el .p12.");
  }

  const certAsn1 = forge.pki.certificateToAsn1(cert);
  const certDerBuffer = Buffer.from(
    forge.asn1.toDer(certAsn1).getBytes(),
    "binary",
  );
  const certBase64 = formatearBase64Lineas(certDerBuffer.toString("base64"));
  const certDigest = sha1Base64(certDerBuffer);

  const modulusB64 = formatearBase64Lineas(
    hexToBase64(privateKey.n.toString(16)),
  );
  const exponentB64 = hexToBase64(privateKey.e.toString(16));

  const issuerName = obtenerIssuerRFC2253(cert);
  const serialNumberDecimal = hexToDecimal(cert.serialNumber);

  const rand = Math.floor(100000 + Math.random() * 900000);
  const signatureId = `Signature${rand}`;
  const signedPropertiesId = `Signature${rand}-SignedProperties${rand}`;
  const signedInfoId = `Signature-SignedInfo${rand}`;
  const keyInfoId = `Certificate${rand}`;
  const objectId = `Signature${rand}-Object${rand}`;
  const referenceId = `Reference-ID-${rand}`;
  const signatureValueId = `SignatureValue${rand}`;

  const signingTime = new Date().toISOString().replace(/\.\d{3}Z$/, "-05:00");

  // 1. Digest del comprobante (sin declaración XML)
  const xmlLimpio = xmlSinFirma.replace(/<\?xml[^>]*\?>\s*/i, "").trim();
  const comprobanteDigest = sha1Base64(Buffer.from(xmlLimpio, "utf8"));

  // 2. SignedProperties
  const signedProperties = `<etsi:SignedProperties xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#" Id="${signedPropertiesId}"><etsi:SignedSignatureProperties><etsi:SigningTime>${signingTime}</etsi:SigningTime><etsi:SigningCertificate><etsi:Cert><etsi:CertDigest><ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod><ds:DigestValue>${certDigest}</ds:DigestValue></etsi:CertDigest><etsi:IssuerSerial><ds:X509IssuerName>${issuerName}</ds:X509IssuerName><ds:X509SerialNumber>${serialNumberDecimal}</ds:X509SerialNumber></etsi:IssuerSerial></etsi:Cert></etsi:SigningCertificate></etsi:SignedSignatureProperties><etsi:SignedDataObjectProperties><etsi:DataObjectFormat ObjectReference="#${referenceId}"><etsi:Description>contenido comprobante</etsi:Description><etsi:MimeType>text/xml</etsi:MimeType></etsi:DataObjectFormat></etsi:SignedDataObjectProperties></etsi:SignedProperties>`;
  const signedPropertiesDigest = sha1Base64(
    Buffer.from(signedProperties, "utf8"),
  );

  // 3. KeyInfo
  const keyInfo = `<ds:KeyInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#" Id="${keyInfoId}">
<ds:X509Data>
<ds:X509Certificate>
${certBase64}
</ds:X509Certificate>
</ds:X509Data>
<ds:KeyValue>
<ds:RSAKeyValue>
<ds:Modulus>
${modulusB64}
</ds:Modulus>
<ds:Exponent>${exponentB64}</ds:Exponent>
</ds:RSAKeyValue>
</ds:KeyValue>
</ds:KeyInfo>`;
  const keyInfoDigest = sha1Base64(Buffer.from(keyInfo, "utf8"));

  // 4. SignedInfo y firma RSA-SHA1
  const signedInfo = `<ds:SignedInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#" Id="${signedInfoId}"><ds:CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></ds:CanonicalizationMethod><ds:SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></ds:SignatureMethod><ds:Reference Id="SignedPropertiesID${rand}" Type="http://uri.etsi.org/01903#SignedProperties" URI="#${signedPropertiesId}"><ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod><ds:DigestValue>${signedPropertiesDigest}</ds:DigestValue></ds:Reference><ds:Reference URI="#${keyInfoId}"><ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod><ds:DigestValue>${keyInfoDigest}</ds:DigestValue></ds:Reference><ds:Reference Id="${referenceId}" URI="#comprobante"><ds:Transforms><ds:Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></ds:Transform></ds:Transforms><ds:DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></ds:DigestMethod><ds:DigestValue>${comprobanteDigest}</ds:DigestValue></ds:Reference></ds:SignedInfo>`;

  const md = forge.md.sha1.create();
  md.update(signedInfo, "utf8");
  const signatureBytes = privateKey.sign(md);
  const signatureValueB64 = formatearBase64Lineas(
    Buffer.from(signatureBytes, "binary").toString("base64"),
  );

  // 5. Ensamblar bloque <ds:Signature> dentro de </factura>
  const signatureBlock = `<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#" Id="${signatureId}">
${signedInfo}
<ds:SignatureValue Id="${signatureValueId}">
${signatureValueB64}
</ds:SignatureValue>
${keyInfo}
<ds:Object Id="${objectId}"><etsi:QualifyingProperties Target="#${signatureId}">${signedProperties}</etsi:QualifyingProperties></ds:Object>
</ds:Signature>`;

  return xmlSinFirma.replace("</factura>", `${signatureBlock}\n</factura>`);
}
