
-- Create profiles table
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email)
  VALUES (NEW.id, NEW.email);
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Update RLS: allow all authenticated users to SELECT all roadmap_items
DROP POLICY "Users can view own roadmap items" ON public.roadmap_items;
CREATE POLICY "Authenticated users can view all roadmap items"
  ON public.roadmap_items FOR SELECT
  TO authenticated
  USING (true);

-- Update RLS: allow all authenticated users to SELECT all sprints
DROP POLICY "Users can view own sprints" ON public.sprints;
CREATE POLICY "Authenticated users can view all sprints"
  ON public.sprints FOR SELECT
  TO authenticated
  USING (true);

-- Update RLS: allow all authenticated users to SELECT all sprint_items
DROP POLICY "Users can view own sprint items" ON public.sprint_items;
CREATE POLICY "Authenticated users can view all sprint items"
  ON public.sprint_items FOR SELECT
  TO authenticated
  USING (true);
