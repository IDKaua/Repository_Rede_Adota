import logo from './logo.png'
import feiraAdocao1 from './feira-adocao-1.jpg'
import vacinacao1 from './vacinacao-1.jpg'
import castracao1 from './castracao-1.jpg'

export const assets = { logo }

// Capa padrão por tipo, para eventos salvos sem imagem
export const capasEvento = {
  'Feiras de Adoção': feiraAdocao1,
  'Campanhas de Vacinação': vacinacao1,
  'Mutirão de Castração': castracao1,
}

export const tiposDeEvento = [
  'Todos',
  'Feiras de Adoção',
  'Campanhas de Vacinação',
  'Mutirão de Castração',
]