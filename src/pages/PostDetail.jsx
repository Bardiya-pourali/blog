import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import Comments from '../components/Comments';
import  api, { imageUrl } from '../components/api';

const PostDetail = () => {
  const { id } = useParams();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    fetchPost();
    const userData = localStorage.getItem('user');
    if (userData) {
      setCurrentUser(JSON.parse(userData));
    }
  }, [id]);


  const fetchPost = async () => {
    try {
      const response = await api.get(`posts/${id}`);
      setPost(response.data);
    } catch (error) {
      toast.error('Post not found');
      navigate('/');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!post) return null;

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <article className="bg-white rounded-xl shadow-lg overflow-hidden">
        {post.image_url && (
          <img src={`${post.image_url}`} alt={post.title} className="w-full h-96 object-cover" />
        )}
        
        <div className="p-8">
          <div className="flex items-center text-sm text-gray-500 mb-4">
            <span className="font-medium text-blue-600">{post.username}</span>
            <span className="mx-2">•</span>
            <span>{new Date(post.created_at).toLocaleDateString('fa-IR')}</span>
          </div>
          
          <h1 className="text-4xl font-bold text-gray-800 mb-6">{post.title}</h1>
          
          <div 
            className="prose max-w-none text-gray-700 leading-relaxed"
            dangerouslySetInnerHTML={{ __html: post.content }} 
          />
          
          {currentUser && currentUser.id === post.user_id && (
            <div className="flex gap-4 mt-8 pt-6 border-t">
              <Link to={`/edit/${post.id}`} className="btn-primary">
                Edit Post
              </Link>
              <button
                onClick={async () => {
                  if (window.confirm('Delete this post?')) {
                    try {
                      const token = localStorage.getItem('token');
                      await api.delete(`posts/${post.id}`, {
                        headers: { Authorization: `Bearer ${token}` }
                      });
                      toast.success('Post deleted');
                      navigate('/');
                    } catch (error) {
                      toast.error('Failed to delete');
                    }
                  }
                }}
                className="bg-red-500 text-white px-6 py-2 rounded-lg hover:bg-red-600 transition-colors"
              >
                Delete Post
              </button>
            </div>
          )}
        </div>
      </article>
      
      <Comments postId={post.id} />
    </div>
  );
};

export default PostDetail;