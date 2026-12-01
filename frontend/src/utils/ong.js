// Helpers centralizados para exibição de dados da ONG e formatação

export const gerarSigla = (nome) => {
  if (!nome) return 'ON';
  const palavras = nome.trim().split(/\s+/);
  if (palavras.length >= 2) return (palavras[0][0] + palavras[1][0]).toUpperCase();
  return nome.substring(0, 2).toUpperCase();
};

export const obterCor = (id) => {
  const cores = ['bg-brand-500', 'bg-forest-500', 'bg-blue-500', 'bg-orange-500', 'bg-purple-500'];
  return cores[(Number(id) || 0) % cores.length];
};

export const formatarCnpj = (valor = '') => {
  const digitos = String(valor).replace(/\D/g, '');
  if (digitos.length !== 14) return valor;
  return digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
};

// Formata telefone para o padrão wa.me garantindo o DDI 55 (Brasil)
export const whatsappNumero = (telefone) => {
  const digitos = String(telefone || '').replace(/\D/g, '');
  if (!digitos) return '';
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  return digitos;
};

export const whatsappOng = (ong) => whatsappNumero(ong?.telefone);