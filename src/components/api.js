import axios from 'axios'

const api =axios.create({
    //  baseURL: 'http://localhost:5000',
     baseURL: 'https://apiblog.bardiyapourali.ir/api/',
    //  withCredentials: true, 
  headers: {
    'Content-Type': 'application/json',
  }
})

export const imageUrl ='https://apiblog.bardiyapourali.ir' 

export default api 